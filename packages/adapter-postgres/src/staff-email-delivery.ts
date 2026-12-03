import { createHash } from 'node:crypto';
import { and, eq, sql } from 'drizzle-orm';
import type { Database, TransactionDatabase } from './database.js';
import {
  staffEmailChallenges,
  staffEmailOutbox,
} from './staff-email-code-schema.js';

export interface StaffEmailDelivery {
  id: string;
  recipient: string;
  challengeId: string;
  locale: 'de' | 'en';
  expiresAt: Date;
  idempotencyKey: string;
  sealedCode: string;
  attempts: number;
  availableAt: Date;
}
export interface StaffEmailDeliveryTransaction {
  row: StaffEmailDelivery | null;
  /** Rechecks challenge validity with a fresh clock immediately before decryption. */
  current(now: Date): Promise<boolean>;
  remove(): Promise<void>;
  retry(attempts: number, availableAt: Date): Promise<void>;
}
export interface StaffEmailDeliveryRepository {
  transact(
    id: string,
    run: (tx: StaffEmailDeliveryTransaction) => Promise<void>,
  ): Promise<void>;
}

/** Only an opaque ID goes to Graphile; no recipient, proof, or sealed/plain code. */
export async function scheduleStaffEmailDelivery(
  tx: TransactionDatabase,
  id: string,
  at: Date,
) {
  await tx.execute(sql`select graphile_worker.add_job(
    identifier := 'staff_email_code',
    payload := ${JSON.stringify({ outboxId: id })}::json,
    run_at := ${at},
    max_attempts := 25,
    job_key := ${'staff-email-code:' + id},
    job_key_mode := 'replace'
  )`);
}

/**
 * Serialize with issuance/redemption on challenge advisory lock 24802 before
 * locking the outbox. Hold both through bounded SMTP and completion: duplicate
 * jobs cannot send concurrently, nor can a replacement/consumption slip between
 * the validity check and send. A crash after SMTP acceptance remains at-least-once.
 */
export function createStaffEmailDeliveryRepository(
  db: Pick<Database, 'transaction'>,
): StaffEmailDeliveryRepository {
  return {
    async transact(id, run) {
      await db.transaction(
        async (tx) => {
          const [owner] = await tx
            .select({ recipient: staffEmailOutbox.recipient })
            .from(staffEmailOutbox)
            .where(eq(staffEmailOutbox.id, id));
          if (!owner) return;
          const lock = createHash('sha256')
            .update(owner.recipient)
            .digest()
            .readInt32BE(0);
          await tx.execute(sql`select pg_advisory_xact_lock(24802, ${lock})`);
          const [row] = await tx
            .select()
            .from(staffEmailOutbox)
            .where(eq(staffEmailOutbox.id, id))
            .for('update');
          await run({
            row: row ?? null,
            async current(now) {
              if (!row || !Number.isFinite(+now) || +row.expiresAt <= +now)
                return false;
              const [challenge] = await tx
                .select()
                .from(staffEmailChallenges)
                .where(
                  and(
                    eq(staffEmailChallenges.email, row.recipient),
                    eq(staffEmailChallenges.id, row.challengeId),
                  ),
                )
                .for('update');
              return (
                !!challenge &&
                !challenge.consumedAt &&
                challenge.attempts < 5 &&
                +challenge.createdAt <= +now &&
                +challenge.expiresAt > +now &&
                +challenge.expiresAt === +row.expiresAt &&
                challenge.locale === row.locale
              );
            },
            async remove() {
              await tx
                .delete(staffEmailOutbox)
                .where(eq(staffEmailOutbox.id, id));
            },
            async retry(attempts, availableAt) {
              await tx
                .update(staffEmailOutbox)
                .set({ attempts, availableAt })
                .where(eq(staffEmailOutbox.id, id));
              await scheduleStaffEmailDelivery(tx, id, availableAt);
            },
          });
        },
        { isolationLevel: 'read committed' },
      );
    },
  };
}

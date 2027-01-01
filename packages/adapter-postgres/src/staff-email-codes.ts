import { staffSessionPolicy, type StaffSessionPolicy } from '@nennbox/core';
import { createHash } from 'node:crypto';
import { and, eq, sql } from 'drizzle-orm';
import {
  normalizeTeamEmail,
  ProviderError,
  type StaffEmailBudgetLane,
  type StaffEmailChallenge,
  type StaffEmailCodeStore,
} from '@nennbox/core';
import type { Database } from './database.js';
import { staffAccounts } from './staff-auth-schema.js';
import { proveRegistrationSession } from './staff-passkey-registration-session.js';
import {
  asStaffAccount,
  lockStaffAccount,
  validStaffHash,
  validStaffTime,
} from './staff-auth-locks.js';
import {
  staffEmailAudit,
  staffEmailBudgets,
  staffEmailChallenges,
  staffEmailOutbox,
} from './staff-email-code-schema.js';

import { scheduleStaffEmailDelivery } from './staff-email-delivery.js';

const lanes: StaffEmailBudgetLane[] = [
  'request-ip',
  'request-email',
  'verify-ip',
  'verify-email',
];
const digest = (key: string) => createHash('sha256').update(key).digest('hex');
const lockId = (key: string) =>
  createHash('sha256').update(key).digest().readInt32BE(0);

/** All budget advisory locks precede challenge, then account, then (future) sessions.
 * Two-int advisory namespaces keep budget/challenge locks disjoint. Sort actual
 * lock IDs, not unhashed keys, so hash collisions only add serialization.
 */
export function createStaffEmailCodeStore(
  db: Pick<Database, 'transaction'>,
  proof?: { accountId: string; sessionTokenHash: string; now(): Date },
  policy: () => Promise<StaffSessionPolicy> = async () => staffSessionPolicy,
): StaffEmailCodeStore {
  return {
    async transact(input, run) {
      const email = normalizeTeamEmail(input.email);
      if (
        email !== input.email ||
        email.length > 512 ||
        !validStaffHash(input.clientKey) ||
        (proof && !validStaffHash(proof.sessionTokenHash))
      )
        throw new ProviderError(
          'invalid_input',
          'Invalid authentication context',
        );
      const emailKey = digest(email);
      const keyFor = (lane: StaffEmailBudgetLane) =>
        lane.endsWith('-ip') ? input.clientKey : emailKey;
      return db.transaction(
        async (tx) => {
          const ids = [
            ...new Set(lanes.map((lane) => lockId(lane + ':' + keyFor(lane)))),
          ].sort((a, b) => a - b);
          for (const id of ids)
            await tx.execute(sql`select pg_advisory_xact_lock(24801, ${id})`);
          await tx.execute(
            sql`select pg_advisory_xact_lock(24802, ${lockId(email)})`,
          );
          let consumed: StaffEmailChallenge | null = null;
          return run({
            async getBudget(lane) {
              const [row] = await tx
                .select()
                .from(staffEmailBudgets)
                .where(
                  and(
                    eq(staffEmailBudgets.lane, lane),
                    eq(staffEmailBudgets.key, keyFor(lane)),
                  ),
                )
                .for('update');
              return row
                ? { startedAt: row.startedAt, count: row.count }
                : null;
            },
            async putBudget(lane, value) {
              await tx
                .insert(staffEmailBudgets)
                .values({ lane, key: keyFor(lane), ...value })
                .onConflictDoUpdate({
                  target: [staffEmailBudgets.lane, staffEmailBudgets.key],
                  set: value,
                });
            },
            async getChallenge() {
              const [row] = await tx
                .select()
                .from(staffEmailChallenges)
                .where(eq(staffEmailChallenges.email, email))
                .for('update');
              // Preserve the shared resend cooldown, but never accept another session's proof.
              return row &&
                (row.sessionTokenHash ?? null) !==
                  (proof?.sessionTokenHash ?? null)
                ? { ...row, consumedAt: row.createdAt }
                : (row ?? null);
            },
            async putChallenge(value) {
              await tx
                .insert(staffEmailChallenges)
                .values({
                  email,
                  ...value,
                  sessionTokenHash: proof?.sessionTokenHash ?? null,
                })
                .onConflictDoUpdate({
                  target: staffEmailChallenges.email,
                  set: {
                    ...value,
                    sessionTokenHash: proof?.sessionTokenHash ?? null,
                  },
                });
              consumed = value.consumedAt ? value : null;
            },
            async enqueueMail(value) {
              // Bind the sealed delivery to this transaction's current challenge.
              const [challenge] = await tx
                .select()
                .from(staffEmailChallenges)
                .where(eq(staffEmailChallenges.email, email))
                .for('update');
              if (
                !challenge ||
                challenge.consumedAt ||
                value.recipient !== email ||
                value.challengeId !== challenge.id ||
                value.locale !== challenge.locale ||
                value.expiresAt.getTime() !== challenge.expiresAt.getTime()
              )
                throw new ProviderError(
                  'invalid_input',
                  'Invalid staff email delivery',
                );
              const [inserted] = await tx
                .insert(staffEmailOutbox)
                .values(value)
                .onConflictDoNothing({
                  target: staffEmailOutbox.idempotencyKey,
                })
                .returning({ id: staffEmailOutbox.id });
              if (inserted)
                await scheduleStaffEmailDelivery(
                  tx,
                  inserted.id,
                  challenge.createdAt,
                );
            },
            async resolveVerifiedAccount(locale) {
              if (!consumed || consumed.locale !== locale)
                throw new ProviderError(
                  'invalid_input',
                  'Email proof required',
                );
              if (proof) {
                const account = await lockStaffAccount(tx, proof.accountId);
                if (
                  !account ||
                  account.status !== 'active' ||
                  account.email !== email
                )
                  return null;
                if (
                  !(await proveRegistrationSession(
                    tx,
                    account.id,
                    proof.sessionTokenHash,
                    proof.now(),
                    await policy(),
                  ))
                )
                  return null;
                return asStaffAccount(account);
              }
              // Concurrent trusted account creation must not overwrite profile/status.
              await tx
                .insert(staffAccounts)
                .values({ email, displayName: '', locale })
                .onConflictDoNothing({ target: staffAccounts.email });
              const [owner] = await tx
                .select({ id: staffAccounts.id })
                .from(staffAccounts)
                .where(eq(staffAccounts.email, email));
              const account = owner
                ? await lockStaffAccount(tx, owner.id)
                : undefined;
              return account?.status === 'active' && account.email === email
                ? asStaffAccount(account)
                : null;
            },
            async audit(value) {
              await tx.insert(staffEmailAudit).values({
                action: value.action,
                outcome: value.outcome,
                occurredAt: value.now,
              });
            },
          });
        },
        { isolationLevel: 'read committed' },
      );
    },
  };
}

/** Explicit maintenance entry point, not scheduled here. Bounded work per call.
 * Keep expired challenge/budget/delivery data one day, minimal audit 30 days.
 * SKIP LOCKED never waits on live authentication; each deletion rechecks age.
 */
export async function cleanupStaffEmailCodes(
  db: Pick<Database, 'transaction'>,
  now: Date,
  limit = 500,
) {
  if (
    !validStaffTime(now) ||
    !Number.isSafeInteger(limit) ||
    limit < 1 ||
    limit > 1000
  )
    throw new ProviderError(
      'invalid_input',
      'Invalid authentication retention',
    );
  const expired = new Date(now.getTime() - 24 * 60 * 60_000);
  const auditBefore = new Date(now.getTime() - 30 * 24 * 60 * 60_000);
  if (!validStaffTime(expired) || !validStaffTime(auditBefore))
    throw new ProviderError(
      'invalid_input',
      'Invalid authentication retention',
    );
  await db.transaction(
    async (tx) => {
      for (const [table, column, cutoff] of [
        [staffEmailBudgets, staffEmailBudgets.startedAt, expired],
        [staffEmailChallenges, staffEmailChallenges.expiresAt, expired],
        [staffEmailOutbox, staffEmailOutbox.expiresAt, expired],
        [staffEmailAudit, staffEmailAudit.occurredAt, auditBefore],
      ] as const) {
        await tx.execute(sql`delete from ${table} where ctid in (
        select ctid from ${table} where ${column} < ${cutoff.toISOString()}::timestamptz
        order by ${column} limit ${limit} for update skip locked
      ) and ${column} < ${cutoff.toISOString()}::timestamptz`);
      }
    },
    { isolationLevel: 'read committed' },
  );
}

import { sql } from 'drizzle-orm';
import { enableArchiveSystemOp } from './guards/archive-system-op.js';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { createDatabase } from './database-service.js';
import { migrate } from './database-service.js';
import { seedPaths } from './entry-status-path-fixture.js';
import { createEventRetentionRepository } from './event-retention.js';
import { createEntryDetailRepository } from './entry-detail.js';

const url = process.env.NENNBOX_TEST_DATABASE_URL;
describe.skipIf(!url)('participant credential retention', () => {
  beforeAll(async () => {
    await migrate(url!);
  }, 60_000);
  it('cleans only expired credentials of the requested tenant, including archives, and preserves audits', async () => {
    const { db, pool } = await createDatabase(url!);
    const a = await seedPaths(db, pool, 'access-clean-A');
    const b = await seedPaths(db, pool, 'access-clean-B');
    const clock = new Date('2030-01-01T12:00:00Z');
    const repo = createEventRetentionRepository(db, { now: () => clock });
    try {
      for (const s of [a, b]) {
        await s.addEntry('ok-1');
        for (const expired of [true, false]) {
          const expiry = new Date(clock.getTime() + (expired ? -1 : 1));
          for (const table of [
            'participant_mail_token',
            'driver_portal_session',
          ]) {
            const row = (
              await pool.query(
                `INSERT INTO ${table}(organization_id,event_id,registration_group_id,token_hash,expires_at,revoked_at) VALUES($1,$2,$3,$4,$5,$6) RETURNING id`,
                [
                  s.org.id,
                  s.event.id,
                  s.group.id,
                  crypto.randomUUID(),
                  expiry,
                  expired ? null : clock,
                ],
              )
            ).rows[0];
            if (table === 'driver_portal_session') {
              // A future code on an expired session cascades; an expired code on a live session expires independently.
              for (const codeExpired of [true, false]) {
                await pool.query(
                  'INSERT INTO participant_step_up_code(organization_id,session_id,code_hash,expires_at) VALUES($1,$2,$3,$4)',
                  [
                    s.org.id,
                    row.id,
                    'hash',
                    new Date(clock.getTime() + (codeExpired ? -1 : 1)),
                  ],
                );
              }
              for (const expiredChange of [true, false]) {
                await pool.query(
                  'INSERT INTO participant_email_change(organization_id,event_id,registration_group_id,session_id,email,old_email,code_hash,expires_at) VALUES($1,$2,$3,$4,$5,$6,$7,$8)',
                  [
                    s.org.id,
                    s.event.id,
                    s.group.id,
                    row.id,
                    'new@example.test',
                    'old@example.test',
                    'hash',
                    new Date(clock.getTime() + (expiredChange ? -1 : 1)),
                  ],
                );
              }
              await pool.query(
                "INSERT INTO driver_portal_audit_event(organization_id,event_id,registration_group_id,session_id,action) VALUES($1,$2,$3,$4,'redeem')",
                [s.org.id, s.event.id, s.group.id, row.id],
              );
            }
          }
        }
      }
      await pool.query("UPDATE event SET status='archived' WHERE id=$1", [
        a.event.id,
      ]);
      await repo.cleanupParticipantAccess(a.ctx);
      await repo.cleanupParticipantAccess(a.ctx); // replay is harmless
      for (const table of [
        'participant_mail_token',
        'driver_portal_session',
        'participant_step_up_code',
        'participant_email_change',
      ]) {
        const counts = (
          await pool.query(
            `SELECT organization_id,count(*)::int AS n FROM ${table} WHERE organization_id=ANY($1) GROUP BY organization_id`,
            [[a.org.id, b.org.id]],
          )
        ).rows;
        expect(counts).toEqual(
          expect.arrayContaining([
            { organization_id: a.org.id, n: 1 },
            {
              organization_id: b.org.id,
              n: [
                'participant_step_up_code',
                'participant_email_change',
              ].includes(table)
                ? 4
                : 2,
            },
          ]),
        );
      }
      expect(
        (
          await pool.query(
            'SELECT count(*)::int AS n FROM driver_portal_audit_event WHERE organization_id=$1',
            [a.org.id],
          )
        ).rows[0].n,
      ).toBe(2);
    } finally {
      await db.transaction(async (tx) => {
        await enableArchiveSystemOp(tx);
        await tx.execute(
          sql`delete from event where organization_id = ${a.org.id}`,
        );
      });
      await a.cleanup();
      await b.cleanup();
      await pool.end();
    }
  });
  it('drains more than two batches per table in separate transactions and is repeatable', async () => {
    const { db, pool } = await createDatabase(url!);
    const s = await seedPaths(db, pool, 'access-batches');
    const clock = new Date('2030-01-01T12:00:00Z');
    const repo = createEventRetentionRepository(db, { now: () => clock });
    const batchRows = 501; // More than two production batches (250).
    try {
      await s.addEntry('ok-1');
      for (const table of ['participant_mail_token', 'driver_portal_session']) {
        await pool.query(
          `INSERT INTO ${table}(organization_id,event_id,registration_group_id,token_hash,expires_at)
           SELECT $1,$2,$3,gen_random_uuid()::text,$4::timestamptz FROM generate_series(1,$5)`,
          [s.org.id, s.event.id, s.group.id, clock, batchRows],
        );
      }
      const live = (
        await pool.query(
          `INSERT INTO driver_portal_session(organization_id,event_id,registration_group_id,token_hash,expires_at)
         VALUES($1,$2,$3,gen_random_uuid()::text,$4) RETURNING id`,
          [
            s.org.id,
            s.event.id,
            s.group.id,
            new Date(clock.getTime() + 60_000),
          ],
        )
      ).rows[0].id;
      await pool.query(
        `INSERT INTO participant_step_up_code(organization_id,session_id,code_hash,expires_at)
         SELECT $1,$2,'hash',$3::timestamptz FROM generate_series(1,$4)`,
        [s.org.id, live, clock, batchRows],
      );
      await pool.query(
        `INSERT INTO participant_email_change(organization_id,event_id,registration_group_id,session_id,email,old_email,code_hash,expires_at)
         SELECT $1,$2,$3,$4,'new@example.test','old@example.test','hash',$5::timestamptz FROM generate_series(1,$6)`,
        [s.org.id, s.event.id, s.group.id, live, clock, batchRows],
      );
      // Children with a later TTL must cascade when their expired sessions go.
      await pool.query(
        `INSERT INTO participant_step_up_code(organization_id,session_id,code_hash,expires_at)
         SELECT organization_id,id,'hash',expires_at + interval '1 day'
         FROM driver_portal_session WHERE organization_id=$1`,
        [s.org.id],
      );
      await pool.query(
        `INSERT INTO participant_email_change(organization_id,event_id,registration_group_id,session_id,email,old_email,code_hash,expires_at)
         SELECT organization_id,event_id,registration_group_id,id,'new@example.test','old@example.test','hash',expires_at + interval '1 day'
         FROM driver_portal_session WHERE organization_id=$1`,
        [s.org.id],
      );
      const transactions = vi.spyOn(db, 'transaction');
      try {
        await repo.cleanupParticipantAccess(s.ctx);
        // Three nonempty batches plus the terminating empty batch, for each table.
        expect(transactions).toHaveBeenCalledTimes(16);
        transactions.mockClear();
        await repo.cleanupParticipantAccess(s.ctx);
        expect(transactions).toHaveBeenCalledTimes(4);
      } finally {
        transactions.mockRestore();
      }
      for (const table of [
        'participant_mail_token',
        'driver_portal_session',
        'participant_step_up_code',
        'participant_email_change',
      ]) {
        const { rows } = await pool.query(
          `SELECT count(*)::int AS n FROM ${table} WHERE organization_id=$1`,
          [s.org.id],
        );
        expect(rows[0].n).toBe(table === 'participant_mail_token' ? 0 : 1);
      }
    } finally {
      await s.cleanup();
      await pool.end();
    }
  });
  it('skips locked credentials and confirmation parents, then reclaims them on replay', async () => {
    const testUrl = new URL(url!);
    testUrl.searchParams.set('options', '-c statement_timeout=2000');
    const { db, pool } = await createDatabase(testUrl.toString());
    const s = await seedPaths(db, pool, 'access-batch-locks');
    const clock = new Date('2030-01-01T12:00:00Z');
    const repo = createEventRetentionRepository(db, { now: () => clock });
    const blocker = await pool.connect();
    try {
      await s.addEntry('ok-1');
      const session = (
        await pool.query(
          `INSERT INTO driver_portal_session(organization_id,event_id,registration_group_id,token_hash,expires_at)
         VALUES($1,$2,$3,gen_random_uuid()::text,$4) RETURNING id`,
          [s.org.id, s.event.id, s.group.id, clock],
        )
      ).rows[0].id;
      await pool.query(
        `INSERT INTO participant_email_change(organization_id,event_id,registration_group_id,session_id,email,old_email,code_hash,expires_at)
         VALUES($1,$2,$3,$4,'new@example.test','old@example.test','hash',$5)`,
        [
          s.org.id,
          s.event.id,
          s.group.id,
          session,
          new Date(clock.getTime() + 60_000),
        ],
      );
      await pool.query(
        `INSERT INTO participant_mail_token(organization_id,event_id,registration_group_id,token_hash,expires_at)
         SELECT $1,$2,$3,gen_random_uuid()::text,$4::timestamptz FROM generate_series(1,2)`,
        [s.org.id, s.event.id, s.group.id, clock],
      );
      await blocker.query('BEGIN');
      // Confirmation locks event → group → session → pending, and later revokes
      // every session in the group. Cleanup must not claim another session first.
      await blocker.query('SELECT id FROM event WHERE id=$1 FOR UPDATE', [
        s.event.id,
      ]);
      await blocker.query(
        'SELECT id FROM registration_group WHERE id=$1 FOR UPDATE',
        [s.group.id],
      );
      await blocker.query(
        'SELECT id FROM participant_email_change WHERE session_id=$1 FOR UPDATE',
        [session],
      );
      await blocker.query(
        'SELECT id FROM participant_mail_token WHERE organization_id=$1 LIMIT 1 FOR UPDATE',
        [s.org.id],
      );
      await repo.cleanupParticipantAccess(s.ctx);
      expect(
        (
          await pool.query(
            'SELECT count(*)::int AS n FROM driver_portal_session WHERE organization_id=$1',
            [s.org.id],
          )
        ).rows[0].n,
      ).toBe(1);
      expect(
        (
          await pool.query(
            'SELECT count(*)::int AS n FROM participant_mail_token WHERE organization_id=$1',
            [s.org.id],
          )
        ).rows[0].n,
      ).toBe(1);
      await blocker.query('COMMIT');
      await repo.cleanupParticipantAccess(s.ctx);
      await repo.cleanupParticipantAccess(s.ctx);
      for (const table of [
        'driver_portal_session',
        'participant_email_change',
        'participant_mail_token',
      ]) {
        expect(
          (
            await pool.query(
              `SELECT count(*)::int AS n FROM ${table} WHERE organization_id=$1`,
              [s.org.id],
            )
          ).rows[0].n,
        ).toBe(0);
      }
    } finally {
      await blocker.query('ROLLBACK');
      blocker.release();
      await s.cleanup();
      await pool.end();
    }
  });
  it('records office actors, rejects blank or foreign actions, and anonymizes only the expired event', async () => {
    const { db, pool } = await createDatabase(url!);
    const a = await seedPaths(db, pool, 'access-actor-A');
    const b = await seedPaths(db, pool, 'access-actor-B');
    try {
      const entry = await a.addEntry('ok-1');
      const other = await b.addEntry('ok-1');
      const details = createEntryDetailRepository(db);
      await expect(
        details.revokePortalAccess(a.ctx, entry, ' '),
      ).rejects.toThrow('Actor is required');
      expect(
        await details.revokePortalAccess(b.ctx, entry, 'wrong-tenant'),
      ).toBe(false);
      expect(
        await details.revokePortalAccess(a.ctx, entry, 'issuer#office-user'),
      ).toBe(true);
      expect(
        await details.revokePortalAccess(b.ctx, other, 'issuer#other-user'),
      ).toBe(true);
      expect(
        (
          await pool.query(
            'SELECT actor FROM driver_portal_audit_event WHERE organization_id=$1',
            [a.org.id],
          )
        ).rows,
      ).toEqual([{ actor: 'issuer#office-user' }]);
      await expect(
        pool.query(
          "UPDATE driver_portal_audit_event SET actor=' ' WHERE organization_id=$1",
          [a.org.id],
        ),
      ).rejects.toThrow();
      // Personal phase must erase unexpired credentials too, rather than waiting for access expiry.
      await pool.query(
        "INSERT INTO participant_mail_token(organization_id,event_id,registration_group_id,token_hash,expires_at) VALUES($1,$2,$3,$4,'2200-01-01')",
        [a.org.id, a.event.id, a.group.id, crypto.randomUUID()],
      );
      const repo = createEventRetentionRepository(db, {
        now: () => new Date('2100-01-01'),
      });
      await repo.erase(a.ctx, a.event.id);
      expect(
        (
          await pool.query(
            'SELECT actor FROM driver_portal_audit_event WHERE organization_id=$1',
            [a.org.id],
          )
        ).rows,
      ).toEqual([{ actor: 'retention' }]);
      expect(
        (
          await pool.query(
            'SELECT actor FROM driver_portal_audit_event WHERE organization_id=$1',
            [b.org.id],
          )
        ).rows,
      ).toEqual([{ actor: 'issuer#other-user' }]);
      expect(
        (
          await pool.query(
            'SELECT count(*)::int AS n FROM participant_mail_token WHERE organization_id=$1',
            [a.org.id],
          )
        ).rows[0].n,
      ).toBe(0);
    } finally {
      await a.cleanup();
      await b.cleanup();
      await pool.end();
    }
  });
});

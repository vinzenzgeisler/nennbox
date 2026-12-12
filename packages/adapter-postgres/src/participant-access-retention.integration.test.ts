import { sql } from 'drizzle-orm';
import { enableArchiveSystemOp } from './archive-system-op.js';
import { beforeAll, describe, expect, it } from 'vitest';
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

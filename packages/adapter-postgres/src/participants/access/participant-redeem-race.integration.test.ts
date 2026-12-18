import { describe, expect, it } from 'vitest';
import { hashPersonalLinkToken } from '../../personal-link-token.js';
import { deriveParticipantEmailChangeCode } from './participant-access-key.js';
import { TEST_PARTICIPANT_ACCESS_KEY } from './participant-access-fixture.js';
import { createDatabase } from '../../database-service.js';
import { seedPaths } from '../../entry-status-path-fixture.js';
import { createDriverPortalRepository } from './driver-portal.js';
import {
  mailTokenOf,
  useTestParticipantAccessKey,
} from './participant-access-fixture.js';

const url = process.env.NENNBOX_TEST_DATABASE_URL;
useTestParticipantAccessKey();
describe.skipIf(!url)('participant token revocation race (#307)', () => {
  it('does not create a session when a mail token is revoked while waiting for the event', async () => {
    const { db, pool } = await createDatabase(url!);
    const s = await seedPaths(db, pool, 'redeem-race');
    const locker = await pool.connect();
    let pending:
      | ReturnType<ReturnType<typeof createDriverPortalRepository>['redeem']>
      | undefined;
    try {
      await s.addEntry('ok-1');
      await pool.query(
        "UPDATE registration_group SET contact_email='race@example.test' WHERE id=$1",
        [s.group.id],
      );
      await pool.query(
        "UPDATE entry SET verification_status='verified' WHERE registration_group_id=$1",
        [s.group.id],
      );
      const portal = createDriverPortalRepository(
        db,
        async () => 'https://example.test',
      );
      await portal.request(s.ctx, s.slug, 'race@example.test', 'de');
      const token = await mailTokenOf(pool, s.org.id);
      await locker.query('BEGIN');
      const pid = (await locker.query('SELECT pg_backend_pid() AS pid')).rows[0]
        .pid;
      await locker.query('SELECT id FROM event WHERE id=$1 FOR UPDATE', [
        s.event.id,
      ]);
      pending = portal.redeem(s.ctx, token);
      let blocked = false;
      for (let attempt = 0; attempt < 100; attempt++) {
        const result = await pool.query(
          'SELECT 1 FROM pg_stat_activity WHERE $1::int = ANY(pg_blocking_pids(pid))',
          [pid],
        );
        if (result.rows.length) {
          blocked = true;
          break;
        }
        await new Promise((resolve) => setTimeout(resolve, 20));
      }
      expect(blocked).toBe(true);
      await locker.query(
        'UPDATE participant_mail_token SET revoked_at=now() WHERE registration_group_id=$1',
        [s.group.id],
      );
      await locker.query('COMMIT');
      expect(await pending).toBeNull();
      expect(
        (
          await pool.query(
            'SELECT count(*)::int AS n FROM driver_portal_session WHERE registration_group_id=$1',
            [s.group.id],
          )
        ).rows[0].n,
      ).toBe(0);
    } finally {
      await locker.query('ROLLBACK');
      locker.release();
      await pending;
      await s.cleanup();
      await pool.end();
    }
  });
  it('does not mint or mail old-address credentials behind an email confirmation barrier', async () => {
    const { db, pool } = await createDatabase(url!);
    const s = await seedPaths(db, pool, 'resend-race');
    const locker = await pool.connect();
    const operations: Promise<unknown>[] = [];
    try {
      await s.addEntry('ok-1');
      await pool.query(
        "UPDATE registration_group SET contact_email='old@example.test' WHERE id=$1",
        [s.group.id],
      );
      await pool.query(
        "UPDATE entry SET verification_status='verified' WHERE registration_group_id=$1",
        [s.group.id],
      );
      const portal = createDriverPortalRepository(
        db,
        async () => 'https://example.test',
      );
      await portal.request(s.ctx, s.slug, 'old@example.test', 'de');
      const oldToken = await mailTokenOf(pool, s.org.id);
      await pool.query(
        "UPDATE participant_mail_token SET created_at=now()-interval '2 minutes', expires_at=now()-interval '1 second' WHERE organization_id=$1",
        [s.org.id],
      );
      const session = 'r'.repeat(43);
      await pool.query(
        "INSERT INTO driver_portal_session(organization_id,event_id,registration_group_id,token_hash,expires_at,step_up_expires_at) VALUES($1,$2,$3,$4,now()+interval '1 hour',now()+interval '10 minutes')",
        [s.org.id, s.event.id, s.group.id, hashPersonalLinkToken(session)],
      );
      expect(
        await portal.requestEmailChange(
          s.ctx,
          session,
          'new@example.test',
          'de',
        ),
      ).toBe(true);
      const mail = (
        await pool.query(
          "SELECT variables FROM email_outbox WHERE organization_id=$1 AND template_key='driver-portal-email-change'",
          [s.org.id],
        )
      ).rows[0];
      const code = deriveParticipantEmailChangeCode(
        TEST_PARTICIPANT_ACCESS_KEY,
        mail.variables.accessNonce,
      );
      await locker.query('BEGIN');
      const pid = (await locker.query('SELECT pg_backend_pid() AS pid')).rows[0]
        .pid;
      await locker.query(
        'SELECT id FROM participant_email_change WHERE organization_id=$1 FOR UPDATE',
        [s.org.id],
      );
      const waitFor = async (predicate: string, values: unknown[]) => {
        for (let i = 0; i < 200; i++) {
          const result = await pool.query(predicate, values);
          if (result.rows.length) return;
          await new Promise((resolve) => setTimeout(resolve, 10));
        }
        throw new Error('Expected real database lock barrier');
      };
      const confirm = portal.confirmEmailChange(s.ctx, session, code);
      operations.push(confirm);
      await waitFor(
        'SELECT pid FROM pg_stat_activity WHERE $1::int = ANY(pg_blocking_pids(pid))',
        [pid],
      );
      const resend = portal.resendLink(s.ctx, oldToken, 'de');
      operations.push(resend);
      await waitFor(
        'SELECT a.pid FROM pg_stat_activity a WHERE EXISTS (SELECT 1 FROM pg_stat_activity b WHERE $1::int = ANY(pg_blocking_pids(b.pid)) AND b.pid = ANY(pg_blocking_pids(a.pid)))',
        [pid],
      );
      await locker.query('COMMIT');
      expect(await confirm).toBe(true);
      await resend;
      expect(
        (
          await pool.query(
            'SELECT count(*)::int AS n FROM participant_mail_token WHERE organization_id=$1 AND revoked_at IS NULL AND expires_at>now()',
            [s.org.id],
          )
        ).rows[0].n,
      ).toBe(0);
      expect(
        (
          await pool.query(
            "SELECT count(*)::int AS n FROM email_outbox WHERE organization_id=$1 AND recipient='old@example.test' AND idempotency_key LIKE 'driver-portal-resend:%' AND variables ? 'accessNonce'",
            [s.org.id],
          )
        ).rows[0].n,
      ).toBe(0);
    } finally {
      await locker.query('ROLLBACK');
      locker.release();
      await Promise.allSettled(operations);
      await s.cleanup();
      await pool.end();
    }
  });
});

import { describe, expect, it } from 'vitest';
import { createDatabase } from './database-service.js';
import { seedPaths } from './entry-status-path-fixture.js';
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
});

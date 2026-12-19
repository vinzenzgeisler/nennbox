import { beforeAll, describe, expect, it } from 'vitest';
import { createDatabase, migrate } from '../../database-service.js';
import { seedPaths } from '../../entry-status-path-fixture.js';
import { createEventRetentionRepository } from '../../event-retention.js';

const url = process.env.NENNBOX_TEST_DATABASE_URL;
describe.skipIf(!url)('session retention progress past locked windows', () => {
  beforeAll(async () => migrate(url!), 60_000);
  it.each([
    { locked: 250, early: '2029-01-01', later: '2029-01-02' },
    {
      locked: 501,
      early: '2029-01-01 00:00:00.000001+00',
      later: '2029-01-01 00:00:00.000002+00',
    },
  ])(
    'deletes the free group past $locked locked sessions in the first run, then reclaims the prefix on replay',
    async ({ locked, early, later }) => {
      const testUrl = new URL(url!);
      testUrl.searchParams.set('options', '-c statement_timeout=2000');
      const { db, pool } = await createDatabase(testUrl.toString());
      const s = await seedPaths(db, pool, 'session-retention-starvation');
      const blocker = await pool.connect();
      const clock = new Date('2030-01-01T12:00:00Z');
      const repo = createEventRetentionRepository(db, { now: () => clock });
      try {
        const freeGroup = (
          await pool.query(
            'INSERT INTO registration_group(organization_id,event_id,person_id) VALUES($1,$2,$3) RETURNING id',
            [s.org.id, s.event.id, s.person.id],
          )
        ).rows[0].id;
        await pool.query(
          `INSERT INTO driver_portal_session(organization_id,event_id,registration_group_id,token_hash,expires_at)
         SELECT $1,$2,$3,gen_random_uuid()::text,$4::timestamptz FROM generate_series(1,$5)`,
          [s.org.id, s.event.id, s.group.id, early, locked],
        );
        const freeSession = (
          await pool.query(
            `INSERT INTO driver_portal_session(organization_id,event_id,registration_group_id,token_hash,expires_at)
           VALUES($1,$2,$3,gen_random_uuid()::text,$4) RETURNING id`,
            [s.org.id, s.event.id, freeGroup, later],
          )
        ).rows[0].id;
        await blocker.query('BEGIN');
        await blocker.query(
          'SELECT id FROM registration_group WHERE id=$1 FOR UPDATE',
          [s.group.id],
        );
        await repo.cleanupParticipantAccess(s.ctx);
        expect(
          (
            await pool.query(
              'SELECT id FROM driver_portal_session WHERE id=$1',
              [freeSession],
            )
          ).rows,
        ).toEqual([]);
        expect(
          (
            await pool.query(
              'SELECT count(*)::int AS n FROM driver_portal_session WHERE organization_id=$1',
              [s.org.id],
            )
          ).rows[0].n,
        ).toBe(locked);
        await blocker.query('COMMIT');
        await repo.cleanupParticipantAccess(s.ctx);
        expect(
          (
            await pool.query(
              'SELECT count(*)::int AS n FROM driver_portal_session WHERE organization_id=$1',
              [s.org.id],
            )
          ).rows[0].n,
        ).toBe(0);
      } finally {
        await blocker.query('ROLLBACK');
        blocker.release();
        await s.cleanup();
        await pool.end();
      }
    },
  );
});

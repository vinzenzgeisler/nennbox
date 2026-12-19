import { describe, expect, it } from 'vitest';
import { createDatabase } from '../../database-service.js';
import { seedPaths } from '../../entry-status-path-fixture.js';
import { createDriverPortalRepository } from './driver-portal.js';
import { hashPersonalLinkToken } from '../../personal-link-token.js';

const url = process.env.NENNBOX_TEST_DATABASE_URL;

/** Review finding P1-4 (PR #306): the repository reports each daily renewal so the route can renew the cookie. */
describe.skipIf(!url)('sliding session renewal signal (#291)', () => {
  it('reports a renewal once per day for a mail-link session, never for a fresh or a classic one', async () => {
    const { db, pool } = await createDatabase(url!);
    const s = await seedPaths(db, pool, 'p-renew');
    try {
      await s.addEntry('ok-1');
      const portal = createDriverPortalRepository(
        db,
        async () => 'https://example.test',
      );
      const insert = (token: string, source: string, interval: string) =>
        pool.query(
          `INSERT INTO driver_portal_session(organization_id,event_id,registration_group_id,token_hash,expires_at,source)
           VALUES($1,$2,$3,$4,now()+interval '${interval}',$5)`,
          [
            s.org.id,
            s.event.id,
            s.group.id,
            hashPersonalLinkToken(token),
            source,
          ],
        );
      const old = 'o'.repeat(43);
      const fresh = 'f'.repeat(43);
      const classic = 'c'.repeat(43);
      await insert(old, 'mail-link', '20 days');
      await insert(fresh, 'mail-link', '29 days 23 hours');
      await insert(classic, 'magic-link', '10 minutes');
      // First use after a day: renewed, with the full 30-day lifetime.
      expect((await portal.session(s.ctx, old))?.sessionRenewal).toEqual({
        maxAgeSeconds: 30 * 24 * 60 * 60,
      });
      const days = async (token: string) =>
        Number(
          (
            await pool.query(
              'SELECT extract(epoch from expires_at - now())/86400 AS d FROM driver_portal_session WHERE token_hash=$1',
              [hashPersonalLinkToken(token)],
            )
          ).rows[0]!.d,
        );
      expect(await days(old)).toBeGreaterThan(29.9);
      // Second use the same day: no further write, no cookie renewal.
      expect((await portal.session(s.ctx, old))?.sessionRenewal).toBeNull();
      expect((await portal.session(s.ctx, fresh))?.sessionRenewal).toBeNull();
      expect((await portal.session(s.ctx, classic))?.sessionRenewal).toBeNull();
      expect(await days(classic)).toBeLessThan(0.1);
      // The view carries the signal to the route.
      await pool.query(
        "UPDATE driver_portal_session SET expires_at=now()+interval '5 days' WHERE token_hash=$1",
        [hashPersonalLinkToken(old)],
      );
      expect((await portal.view(s.ctx, old))?.sessionRenewal).toEqual({
        maxAgeSeconds: 30 * 24 * 60 * 60,
      });
    } finally {
      await s.cleanup();
      await pool.end();
    }
  });
});

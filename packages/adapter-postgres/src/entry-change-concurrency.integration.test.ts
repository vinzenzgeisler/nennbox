import { afterEach, expect, it } from 'vitest';
import { PgDialect } from 'drizzle-orm/pg-core';
import { staticCanonicalOrigin } from '@nennbox/core';
import { createDatabase } from './database-service.js';
import { createDriverPortalRepository } from './participants/access/driver-portal.js';
import { createEntryChangeRepository } from './entry-change-requests.js';
import { hashPersonalLinkToken } from './personal-link-token.js';
import { seedPaths } from './entry-status-path-fixture.js';
const cleanup: Array<() => Promise<unknown>> = [];
afterEach(async () => {
  while (cleanup.length) await cleanup.pop()!();
});
async function fixture() {
  const { db, pool } = await createDatabase(
    process.env.NENNBOX_TEST_DATABASE_URL!,
  );
  cleanup.push(() => pool.end());
  const s = await seedPaths(db, pool, 'independent-review', { max: 10 });
  cleanup.push(() => s.cleanup());
  const entry = await s.addEntry('ok-1');
  const token = 'z'.repeat(48);
  await pool.query(
    "insert into driver_portal_session(organization_id,event_id,registration_group_id,token_hash,expires_at,step_up_expires_at) values($1,$2,$3,$4,now()+interval '1 hour',now()+interval '15 minutes')",
    [s.org.id, s.event.id, s.group.id, hashPersonalLinkToken(token)],
  );
  await pool.query(
    "update registration_group set blood_group='A+' where id=$1",
    [s.group.id],
  );
  const portal = createDriverPortalRepository(
    db,
    staticCanonicalOrigin('https://review.invalid'),
  );
  return { db, pool, s, entry, token, portal };
}
it.skipIf(!process.env.NENNBOX_TEST_DATABASE_URL)(
  'serializes health erasure and sibling approval without deadlock or restored health values',
  async () => {
    const { db, pool, s, entry, token, portal } = await fixture();
    await pool.query(
      'update event set registration_form_config=$2 where id=$1',
      [
        s.event.id,
        JSON.stringify({
          fields: { bloodGroup: { state: 'optional' } },
          changeRights: { bloodGroup: 'approval' },
        }),
      ],
    );
    await pool.query(
      "insert into consent_evidence(organization_id,event_id,registration_group_id,text_key,text_version,language,text_hash,accepted_at) values($1,$2,$3,'health','1','de',$4,now())",
      [s.org.id, s.event.id, s.group.id, 'f'.repeat(64)],
    );
    await portal.submitChanges(s.ctx, token, entry, { bloodGroup: 'B+' });
    const sibling = await s.addEntry('ok-1');
    await portal.submitChanges(s.ctx, token, sibling, { bloodGroup: 'B+' });
    const changes = createEntryChangeRepository(db);
    const [pending] = await changes.list(s.ctx, {
      entryId: sibling,
      status: 'pending',
    });
    let signal!: () => void, release!: () => void;
    const reached = new Promise<void>((r) => (signal = r)),
      gate = new Promise<void>((r) => (release = r));
    const hooked = new Proxy(db, {
      get(target, key) {
        if (key === 'transaction')
          return (run: Parameters<typeof db.transaction>[0]) =>
            target.transaction(async (tx) => {
              let intercepted = false;
              const proxy = new Proxy(tx, {
                get(inner, prop) {
                  if (prop === 'execute')
                    return async (...args: Parameters<typeof tx.execute>) => {
                      // Pause after the eraser has acquired its group/memory locks,
                      // not at preliminary lineage discovery/advisory-lock statements.
                      const query = args[0];
                      const statement =
                        typeof query === 'string'
                          ? query
                          : new PgDialect().sqlToQuery(query.getSQL()).sql;
                      if (
                        !intercepted &&
                        statement.includes('app.event_maintenance')
                      ) {
                        intercepted = true;
                        signal();
                        await gate;
                      }
                      return inner.execute(...args);
                    };
                  const value = Reflect.get(inner, prop);
                  return typeof value === 'function'
                    ? value.bind(inner)
                    : value;
                },
              });
              return run(proxy);
            });
        const value = Reflect.get(target, key);
        return typeof value === 'function' ? value.bind(target) : value;
      },
    });
    const eraser = createDriverPortalRepository(
      hooked,
      staticCanonicalOrigin('https://review.invalid'),
    );
    const erasure = eraser.deleteHealthData(s.ctx, token, entry);
    await reached;
    const decision = changes.decide(
      s.ctx,
      pending!.id,
      { accept: true },
      'review',
    );
    const settled = Promise.allSettled([erasure, decision]);
    let blocked = false;
    for (let i = 0; i < 100; i++) {
      const result = await pool.query(
        "select 1 from pg_stat_activity where datname=current_database() and wait_event_type='Lock' and query ilike '%registration_group%'",
      );
      if (result.rowCount) {
        blocked = true;
        break;
      }
      await new Promise((r) => setTimeout(r, 10));
    }
    release();
    const result = await settled;
    expect(blocked).toBe(true);
    expect(result).toEqual([
      { status: 'fulfilled', value: true },
      { status: 'fulfilled', value: { result: 'already_decided' } },
    ]);
    expect(
      (
        await pool.query(
          'select blood_group from registration_group where id=$1',
          [s.group.id],
        )
      ).rows[0].blood_group,
    ).toBeNull();
    expect(
      (
        await pool.query(
          'select old_value,new_value,status from entry_change_request where entry_id=$1',
          [sibling],
        )
      ).rows[0],
    ).toMatchObject({ old_value: null, new_value: null, status: 'withdrawn' });
  },
  10000,
);

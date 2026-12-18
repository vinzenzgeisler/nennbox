import { afterEach, describe, expect, it } from 'vitest';
import { staticCanonicalOrigin } from '@nennbox/core';
import { createDatabase } from './database-service.js';
import { createDriverPortalRepository } from './participants/access/driver-portal.js';
import { hashPersonalLinkToken } from './personal-link-token.js';
import { seedPaths } from './entry-status-path-fixture.js';

const url = process.env.NENNBOX_TEST_DATABASE_URL;
const token = 'p'.repeat(48);
const cleanups: Array<() => Promise<void>> = [];
afterEach(async () => {
  while (cleanups.length) await cleanups.pop()!();
});
async function fixture() {
  const { db, pool } = await createDatabase(url!);
  cleanups.push(() => pool.end());
  const s = await seedPaths(db, pool, 'change-privacy', { max: 10 });
  cleanups.push(() => s.cleanup());
  const entry = await s.addEntry('ok-1');
  await pool.query(
    `INSERT INTO driver_portal_session(organization_id,event_id,registration_group_id,token_hash,expires_at,step_up_expires_at)
     VALUES($1,$2,$3,$4,now()+interval '1 hour',now()+interval '15 minutes')`,
    [s.org.id, s.event.id, s.group.id, hashPersonalLinkToken(token)],
  );
  const portal = createDriverPortalRepository(
    db,
    staticCanonicalOrigin('https://entries.example.test'),
  );
  return { pool, s, entry, portal };
}

describe.skipIf(!url)('portal privacy scope', () => {
  it.each(['make', 'model', 'year'] as const)(
    'omits hidden %s values, rights and requests and refuses writes',
    async (key) => {
      const { pool, s, entry, portal } = await fixture();
      const value = key === 'year' ? 1999 : 'Changed';
      await portal.submitChanges(s.ctx, token, entry, { [key]: value });
      expect((await portal.view(s.ctx, token))?.changes).toHaveLength(1);
      await pool.query(
        'UPDATE event SET registration_form_config=$2 WHERE id=$1',
        [
          s.event.id,
          JSON.stringify({
            fields: { [key]: { state: 'hidden' } },
            changeRights: { [key]: 'free' },
          }),
        ],
      );
      const view = await portal.view(s.ctx, token);
      expect(
        view?.entries.find((row) => row.id === entry)?.values,
      ).not.toHaveProperty(key);
      expect(view?.changeRights).not.toHaveProperty(key);
      expect(view?.changes).toEqual([]);
      expect(
        await portal.submitChanges(s.ctx, token, entry, { [key]: value }),
      ).toMatchObject({
        result: 'refused',
        refused: [{ key, reason: 'hidden' }],
      });
      expect(
        (
          await pool.query(
            'SELECT count(*)::int AS n FROM entry_change_request WHERE entry_id=$1',
            [entry],
          )
        ).rows[0].n,
      ).toBe(1);
    },
  );

  it('retains only erasure after final withdrawal, including after reactivation; rejects revoked and expired credentials', async () => {
    const { pool, s, entry, portal } = await fixture();
    await pool.query(
      "UPDATE registration_group SET blood_group='A+' WHERE id=$1",
      [s.group.id],
    );
    expect(await portal.withdraw(s.ctx, token, entry)).toBe(true);
    expect(await portal.session(s.ctx, token)).toBeNull();
    expect(await portal.view(s.ctx, token)).toBeNull();
    expect(await portal.deleteHealthData(s.ctx, token, entry)).toBe(true);
    expect(
      (
        await pool.query(
          'SELECT blood_group FROM registration_group WHERE id=$1',
          [s.group.id],
        )
      ).rows[0].blood_group,
    ).toBeNull();
    await pool.query("UPDATE entry SET acceptance_status='ok-1' WHERE id=$1", [
      entry,
    ]);
    expect(await portal.session(s.ctx, token)).toBeNull();
    expect(
      await portal.submitChanges(s.ctx, token, entry, { phone: '999' }),
    ).toEqual({ result: 'not_found' });
    await pool.query(
      'UPDATE driver_portal_session SET revoked_at=now() WHERE registration_group_id=$1',
      [s.group.id],
    );
    expect(await portal.deleteHealthData(s.ctx, token, entry)).toBe(false);
    await pool.query(
      "UPDATE driver_portal_session SET revoked_at=null, expires_at=now()-interval '1 second' WHERE registration_group_id=$1",
      [s.group.id],
    );
    expect(await portal.deleteHealthData(s.ctx, token, entry)).toBe(false);
  });
  it('audits the withdrawal of pending health requests even without stored health values', async () => {
    const { pool, s, entry, portal } = await fixture();
    await pool.query(
      `INSERT INTO entry_change_request(organization_id,event_id,entry_id,field_key,old_value,new_value,requested_by)
       VALUES($1,$2,$3,'bloodGroup','"0+"','"A+"','driver-portal')`,
      [s.org.id, s.event.id, entry],
    );
    expect(await portal.deleteHealthData(s.ctx, token, entry)).toBe(true);
    const request = await pool.query(
      'SELECT status FROM entry_change_request WHERE entry_id=$1',
      [entry],
    );
    expect(request.rows[0].status).toBe('withdrawn');
    const audit = await pool.query(
      'SELECT changes,actor FROM entry_data_audit_event WHERE entry_id=$1',
      [entry],
    );
    expect(audit.rows).toEqual([
      {
        changes: {
          'changeRequest:bloodGroup': { from: 'pending', to: 'withdrawn' },
        },
        actor: 'driver-portal',
      },
    ]);
  });
});

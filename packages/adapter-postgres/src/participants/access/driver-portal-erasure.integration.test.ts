import { describe, expect, it } from 'vitest';
import { createDatabase } from '../../database-service.js';
import { seedPaths } from '../../entry-status-path-fixture.js';
import { createDriverPortalRepository } from './driver-portal.js';
import { hashPersonalLinkToken } from '../../personal-link-token.js';

const url = process.env.NENNBOX_TEST_DATABASE_URL;
describe.skipIf(!url)('reload-safe health erasure projection', () => {
  it('returns only owned target IDs, never reopens normal access, and respects tenant, revocation and expiry', async () => {
    const { db, pool } = await createDatabase(url!);
    const s = await seedPaths(db, pool, 'portal-erasure');
    try {
      const entry = await s.addEntry('ok-1');
      const deleted = await s.addEntry('gone-w');
      await pool.query(
        "UPDATE entry SET deleted_at=now(),deletion_reason='test' WHERE id=$1",
        [deleted],
      );
      const group = (
        await pool.query(
          'INSERT INTO registration_group(organization_id,event_id,person_id) VALUES($1,$2,$3) RETURNING id',
          [s.org.id, s.event.id, s.person.id],
        )
      ).rows[0].id;
      const foreign = await s.addEntry('gone-w');
      await pool.query(
        'UPDATE entry SET registration_group_id=$1 WHERE id=$2',
        [group, foreign],
      );
      const token = 'e'.repeat(43);
      await pool.query(
        "INSERT INTO driver_portal_session(organization_id,event_id,registration_group_id,token_hash,expires_at,step_up_expires_at) VALUES($1,$2,$3,$4,now()+interval '1 hour',now()+interval '15 minutes')",
        [s.org.id, s.event.id, s.group.id, hashPersonalLinkToken(token)],
      );
      const portal = createDriverPortalRepository(
        db,
        async () => 'https://example.test',
      );
      expect(await portal.healthErasureView(s.ctx, token)).toBeNull();
      await pool.query(
        "UPDATE registration_group SET blood_group='A+',emergency_contact_name='Private contact' WHERE id=$1",
        [s.group.id],
      );
      expect(await portal.withdraw(s.ctx, token, entry)).toBe(true);
      const reduced = { healthErasureOnly: true, entries: [{ id: entry }] };
      expect(await portal.healthErasureView(s.ctx, token)).toEqual(reduced);
      expect(await portal.view(s.ctx, token)).toBeNull();
      expect(await portal.session(s.ctx, token)).toBeNull();
      expect(await portal.ownsEntry(s.ctx, token, entry)).toBeNull();
      expect(await portal.deleteHealthData(s.ctx, token, foreign)).toBe(false);
      expect(await portal.deleteHealthData(s.ctx, token, deleted)).toBe(false);
      expect(
        await portal.healthErasureView(
          {
            ...s.ctx,
            organizationId: crypto.randomUUID() as typeof s.ctx.organizationId,
          },
          token,
        ),
      ).toBeNull();
      expect(await portal.healthErasureView(s.ctx, 'invalid')).toBeNull();
      await pool.query(
        "UPDATE entry SET acceptance_status='ok-1' WHERE id=$1",
        [entry],
      );
      expect(await portal.healthErasureView(s.ctx, token)).toEqual(reduced);
      expect(await portal.view(s.ctx, token)).toBeNull();
      expect(await portal.withdraw(s.ctx, token, entry)).toBe(false);
      expect(
        await portal.submitChanges(s.ctx, token, entry, { phone: '999' }),
      ).toEqual({ result: 'not_found' });
      expect(await portal.deleteHealthData(s.ctx, token, entry)).toBe(true);
      expect(
        (
          await pool.query(
            'SELECT blood_group,emergency_contact_name FROM registration_group WHERE id=$1',
            [s.group.id],
          )
        ).rows[0],
      ).toEqual({ blood_group: null, emergency_contact_name: null });
      await pool.query(
        'UPDATE driver_portal_session SET revoked_at=now() WHERE registration_group_id=$1',
        [s.group.id],
      );
      expect(await portal.healthErasureView(s.ctx, token)).toBeNull();
      await pool.query(
        "UPDATE driver_portal_session SET revoked_at=null,expires_at=now()-interval '1 second' WHERE registration_group_id=$1",
        [s.group.id],
      );
      expect(await portal.healthErasureView(s.ctx, token)).toBeNull();
    } finally {
      await s.cleanup();
      await pool.end();
    }
  });
  it('revokes the presented session on logout, audits it, and never touches another tenant or session', async () => {
    const { db, pool } = await createDatabase(url!);
    const s = await seedPaths(db, pool, 'portal-logout');
    try {
      const mine = 'l'.repeat(43);
      const other = 'm'.repeat(43);
      for (const token of [mine, other])
        await pool.query(
          "INSERT INTO driver_portal_session(organization_id,event_id,registration_group_id,token_hash,expires_at,step_up_expires_at) VALUES($1,$2,$3,$4,now()+interval '1 hour',now()+interval '15 minutes')",
          [s.org.id, s.event.id, s.group.id, hashPersonalLinkToken(token)],
        );
      await s.addEntry('ok-1');
      const portal = createDriverPortalRepository(
        db,
        async () => 'https://example.test',
      );
      const foreign = {
        ...s.ctx,
        organizationId: crypto.randomUUID() as typeof s.ctx.organizationId,
      };
      expect(await portal.logout(foreign, mine)).toBe(false);
      expect(await portal.session(s.ctx, mine)).not.toBeNull();
      expect(await portal.logout(s.ctx, 'short')).toBe(false);
      expect(await portal.logout(s.ctx, mine)).toBe(true);
      expect(await portal.session(s.ctx, mine)).toBeNull();
      expect(await portal.view(s.ctx, mine)).toBeNull();
      expect(await portal.session(s.ctx, other)).not.toBeNull();
      expect(await portal.logout(s.ctx, mine)).toBe(false);
      const audit = await pool.query(
        'SELECT organization_id,registration_group_id,action FROM driver_portal_audit_event',
      );
      expect(audit.rows).toEqual([
        {
          organization_id: s.org.id,
          registration_group_id: s.group.id,
          action: 'logout',
        },
      ]);
    } finally {
      await pool.query(
        'DELETE FROM driver_portal_audit_event WHERE organization_id=$1',
        [s.org.id],
      );
      await s.cleanup();
      await pool.end();
    }
  });
});

import { describe, expect, it } from 'vitest';
import { createDatabase } from './database-service.js';
import { seedPaths } from './entry-status-path-fixture.js';
import { createDriverPortalRepository } from './driver-portal.js';
import { hashPersonalLinkToken } from './personal-link-token.js';

const url = process.env.NENNBOX_TEST_DATABASE_URL;

/** Review finding P0-1 (PR #306): the server, not the screen, enforces the step-up for sensitive data. */
describe.skipIf(!url)('step-up enforcement for health data (#291)', () => {
  const setup = async (label: string) => {
    const { db, pool } = await createDatabase(url!);
    const s = await seedPaths(db, pool, label);
    const entryId = await s.addEntry('ok-1');
    await pool.query(
      "UPDATE registration_group SET contact_email='erika@example.test', blood_group='A+', emergency_contact_name='Max', emergency_contact_phone='123' WHERE id=$1",
      [s.group.id],
    );
    // The form asks for the health fields, otherwise they would answer "hidden".
    await pool.query(
      'UPDATE event SET registration_form_config=$2 WHERE id=$1',
      [
        s.event.id,
        JSON.stringify({
          fields: {
            bloodGroup: { state: 'optional' },
            emergencyContact: { state: 'optional' },
          },
        }),
      ],
    );
    const session = async (token: string, stepUp: boolean) =>
      pool.query(
        `INSERT INTO driver_portal_session(organization_id,event_id,registration_group_id,token_hash,expires_at,step_up_expires_at,source)
         VALUES($1,$2,$3,$4,now()+interval '1 hour',${stepUp ? "now()+interval '10 minutes'" : 'null'},'mail-link')`,
        [s.org.id, s.event.id, s.group.id, hashPersonalLinkToken(token)],
      );
    const stored = async () =>
      (
        await pool.query(
          'SELECT blood_group, emergency_contact_name FROM registration_group WHERE id=$1',
          [s.group.id],
        )
      ).rows[0] as {
        blood_group: string | null;
        emergency_contact_name: string | null;
      };
    const portal = createDriverPortalRepository(
      db,
      async () => 'https://example.test',
    );
    return { s, pool, entryId, session, stored, portal };
  };

  it('refuses every touch of a health field without step-up, so "unchanged" never confirms a guess', async () => {
    const { s, pool, entryId, session, stored, portal } =
      await setup('p-su-patch');
    try {
      const token = 'a'.repeat(43);
      await session(token, false);
      const guess = async (value: string) =>
        portal.submitChanges(s.ctx, token, entryId, { bloodGroup: value });
      // The attack: same stored value, other value, clearing. All answer alike.
      for (const value of ['A+', 'B+']) {
        expect(await guess(value)).toEqual({
          result: 'refused',
          refused: [{ key: 'bloodGroup', reason: 'step_up' }],
        });
      }
      expect(
        await portal.submitChanges(s.ctx, token, entryId, {
          emergencyContact: { name: null, phone: null },
        }),
      ).toEqual({
        result: 'refused',
        refused: [{ key: 'emergencyContact', reason: 'step_up' }],
      });
      expect(await stored()).toEqual({
        blood_group: 'A+',
        emergency_contact_name: 'Max',
      });
      // A refused sensitive field refuses the whole request, ordinary fields included.
      expect(
        await portal.submitChanges(s.ctx, token, entryId, {
          bloodGroup: 'A+',
          make: 'Porsche',
        }),
      ).toMatchObject({ result: 'refused' });
    } finally {
      await s.cleanup();
      await pool.end();
    }
  });

  it('accepts the same requests with a fresh step-up', async () => {
    const { s, pool, entryId, session, stored, portal } =
      await setup('p-su-patch-ok');
    try {
      const token = 'b'.repeat(43);
      await session(token, true);
      expect(
        await portal.submitChanges(s.ctx, token, entryId, { bloodGroup: 'A+' }),
      ).toMatchObject({ result: 'ok', unchanged: ['bloodGroup'] });
      expect(
        await portal.submitChanges(s.ctx, token, entryId, {
          emergencyContact: { name: null, phone: null },
        }),
      ).toMatchObject({ result: 'ok', applied: ['emergencyContact'] });
      expect((await stored()).emergency_contact_name).toBeNull();
    } finally {
      await s.cleanup();
      await pool.end();
    }
  });

  it('deleting health data needs the step-up unless the session is narrowed to erasure after a withdrawal', async () => {
    const { s, pool, entryId, session, stored, portal } =
      await setup('p-su-delete');
    try {
      const plain = 'c'.repeat(43);
      await session(plain, false);
      expect(await portal.deleteHealthData(s.ctx, plain, entryId)).toBe(
        'step_up_required',
      );
      expect((await stored()).blood_group).toBe('A+');
      await pool.query(
        "UPDATE driver_portal_session SET step_up_expires_at=now()+interval '5 minutes'",
      );
      expect(await portal.deleteHealthData(s.ctx, plain, entryId)).toBe(true);
      expect((await stored()).blood_group).toBeNull();
      // Erasure-only (after a withdrawal) stays free of any step-up.
      await pool.query(
        "UPDATE registration_group SET blood_group='B-' WHERE id=$1",
        [s.group.id],
      );
      const narrowed = 'd'.repeat(43);
      await session(narrowed, false);
      await pool.query(
        'UPDATE driver_portal_session SET health_erasure_only=true WHERE token_hash=$1',
        [hashPersonalLinkToken(narrowed)],
      );
      expect(await portal.deleteHealthData(s.ctx, narrowed, entryId)).toBe(
        true,
      );
      expect((await stored()).blood_group).toBeNull();
    } finally {
      await s.cleanup();
      await pool.end();
    }
  });
});

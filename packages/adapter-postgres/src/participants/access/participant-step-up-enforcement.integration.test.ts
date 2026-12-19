import { describe, expect, it } from 'vitest';
import { createDatabase } from '../../database-service.js';
import { seedPaths } from '../../entry-status-path-fixture.js';
import { createDriverPortalRepository } from './driver-portal.js';
import { hashPersonalLinkToken } from '../../personal-link-token.js';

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
            dateOfBirth: { state: 'optional' },
            phone: { state: 'optional' },
            street: { state: 'optional' },
            postalCode: { state: 'optional' },
            city: { state: 'optional' },
            licenseNumber: { state: 'optional' },
          },
        }),
      ],
    );
    await pool.query(
      "UPDATE registration_group SET phone='0151 123', street='Rennweg 1', postal_code='70173', city='Stuttgart', license_number='B123456' WHERE id=$1",
      [s.group.id],
    );
    await pool.query(
      "UPDATE person SET date_of_birth='1987-05-04' WHERE id=(SELECT person_id FROM registration_group WHERE id=$1)",
      [s.group.id],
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

  const identity = [
    'dateOfBirth',
    'phone',
    'street',
    'postalCode',
    'city',
    'licenseNumber',
  ];

  it('hides birth date, address, phone and licence number without step-up and names only the masked fields (review P1-5)', async () => {
    const { s, pool, session, portal } = await setup('p-su-view');
    try {
      const locked = 'f'.repeat(43);
      const unlocked = 'g'.repeat(43);
      await session(locked, false);
      await session(unlocked, true);
      const before = (await portal.view(s.ctx, locked))!;
      expect(before.stepUpLocked).toBe(true);
      expect([...before.lockedFields].sort()).toEqual([...identity].sort());
      const values = before.entries[0]!.values as Record<string, unknown>;
      for (const key of [...identity, 'bloodGroup', 'emergencyContact'])
        expect(values).not.toHaveProperty(key);
      expect(JSON.stringify(before)).not.toMatch(
        /1987|0151 123|Rennweg|70173|Stuttgart|B123456/,
      );
      // Name, class, status, vehicle and the payment state stay visible.
      expect(before.entries[0]).toMatchObject({
        driverName: expect.any(String),
        className: expect.any(String),
        statusCategory: expect.any(String),
      });
      expect(values).toHaveProperty('make');
      expect(before.changeRights).not.toHaveProperty('phone');
      const after = (await portal.view(s.ctx, unlocked))!;
      expect(after.stepUpLocked).toBe(false);
      expect(after.lockedFields).toEqual([]);
      expect(after.entries[0]!.values).toMatchObject({
        dateOfBirth: '1987-05-04',
        phone: '0151 123',
        street: 'Rennweg 1',
        postalCode: '70173',
        city: 'Stuttgart',
        licenseNumber: 'B123456',
      });
    } finally {
      await s.cleanup();
      await pool.end();
    }
  });

  it('refuses reading or changing identity fields through PATCH without step-up, "unchanged" included', async () => {
    const { s, pool, entryId, session, portal } = await setup('p-su-identity');
    try {
      const token = 'h'.repeat(43);
      await session(token, false);
      for (const [key, guess] of [
        ['dateOfBirth', '1987-05-04'],
        ['dateOfBirth', '1990-01-01'],
        ['phone', '0151 123'],
        ['licenseNumber', 'B123456'],
        ['street', 'Rennweg 1'],
      ] as const)
        expect(
          await portal.submitChanges(s.ctx, token, entryId, { [key]: guess }),
        ).toEqual({
          result: 'refused',
          refused: [{ key, reason: 'step_up' }],
        });
      const up = 'i'.repeat(43);
      await session(up, true);
      expect(
        await portal.submitChanges(s.ctx, up, entryId, { phone: '0151 123' }),
      ).toMatchObject({ result: 'ok', unchanged: ['phone'] });
    } finally {
      await s.cleanup();
      await pool.end();
    }
  });
});

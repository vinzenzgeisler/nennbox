import { afterEach, describe, expect, it } from 'vitest';
import { staticCanonicalOrigin } from '@nennbox/core';
import { createDatabase } from './database-service.js';
import { createDriverPortalRepository } from './driver-portal.js';
import { createEntryChangeRepository } from './entry-change-requests.js';
import { createEntryDetailRepository } from './entry-detail.js';
import { entryChangeRequests } from './schema/entry-change.js';
import { hashPersonalLinkToken } from './personal-link-token.js';
import { seedPaths } from './entry-status-path-fixture.js';

const url = process.env.NENNBOX_TEST_DATABASE_URL;
const token = 'r'.repeat(48);
const cleanups: Array<() => Promise<void>> = [];
afterEach(async () => {
  while (cleanups.length) await cleanups.pop()!();
});
async function fixture() {
  const { db, pool } = await createDatabase(url!);
  cleanups.push(() => pool.end());
  const s = await seedPaths(db, pool, 'change-regression', { max: 10 });
  cleanups.push(() => s.cleanup());
  const entry = await s.addEntry('ok-1');
  await pool.query(
    `INSERT INTO driver_portal_session(organization_id,event_id,registration_group_id,token_hash,expires_at,step_up_expires_at)
    VALUES($1,$2,$3,$4,now()+interval '1 hour',now()+interval '15 minutes')`,
    [s.org.id, s.event.id, s.group.id, hashPersonalLinkToken(token)],
  );
  await pool.query(
    "UPDATE registration_group SET phone='111', contact_email='test@example.test' WHERE id=$1",
    [s.group.id],
  );
  const portal = createDriverPortalRepository(
    db,
    staticCanonicalOrigin('https://entries.example.test'),
  );
  const changes = createEntryChangeRepository(db);
  const configure = (config: object) =>
    pool.query('UPDATE event SET registration_form_config=$2 WHERE id=$1', [
      s.event.id,
      JSON.stringify(config),
    ]);
  const consent = () =>
    pool.query(
      `INSERT INTO consent_evidence(organization_id,event_id,registration_group_id,text_key,text_version,language,text_hash,accepted_at)
    VALUES($1,$2,$3,'health','1','de',$4,now())`,
      [s.org.id, s.event.id, s.group.id, 'f'.repeat(64)],
    );
  return { db, pool, s, entry, portal, changes, configure, consent };
}

describe.skipIf(!url)('change mutation regressions', () => {
  it('rejects contact conflicts with a passenger on a sibling start without writing data or audit', async () => {
    const { db, pool, s, entry, portal, configure, consent } = await fixture();
    await configure({
      fields: { emergencyContact: { state: 'optional' } },
      changeRights: {
        emergencyContact: 'free',
        firstName: 'free',
        lastName: 'free',
      },
    });
    await consent();
    const sibling = await s.addEntry('ok-1');
    await pool.query(
      "INSERT INTO entry_passenger(organization_id,event_id,entry_id,first_name,last_name,source,created_by) VALUES($1,$2,$3,'Mara','Test','admin','office')",
      [s.org.id, s.event.id, sibling],
    );
    const view = await portal.view(s.ctx, token);
    expect(view?.entries[0]).not.toHaveProperty('passengers');
    expect(JSON.stringify(view)).not.toContain('Mara');
    await pool.query(
      "UPDATE driver_portal_session SET step_up_expires_at=now()-interval '1 minute' WHERE registration_group_id=$1",
      [s.group.id],
    );
    expect((await portal.view(s.ctx, token))?.entries[0]).not.toHaveProperty(
      'passengers',
    );
    await pool.query(
      "UPDATE driver_portal_session SET step_up_expires_at=now()+interval '15 minutes' WHERE registration_group_id=$1",
      [s.group.id],
    );
    const patch = {
      emergencyContactName: 'Mara Test',
      emergencyContactPhone: '333',
    };
    expect(
      await createEntryDetailRepository(db).updateDriver(
        s.ctx,
        entry,
        patch,
        'office',
      ),
    ).toBe('distinct_participants');
    expect(
      await portal.submitChanges(s.ctx, token, entry, {
        emergencyContact: { name: 'Mara Test', phone: '333' },
      }),
    ).toMatchObject({
      result: 'refused',
      violations: ['passengerMatchesEmergencyContact'],
    });
    const driverConflict = await portal.submitChanges(s.ctx, token, entry, {
      firstName: 'Mara',
      lastName: 'Test',
    });
    expect(driverConflict).toMatchObject({
      result: 'refused',
      violations: ['passengerMatchesDriver'],
    });
    expect(JSON.stringify(driverConflict)).not.toContain('Mara');
    expect(
      (
        await pool.query(
          'SELECT emergency_contact_name FROM registration_group WHERE id=$1',
          [s.group.id],
        )
      ).rows[0].emergency_contact_name,
    ).toBeNull();
    expect(
      (
        await pool.query(
          'SELECT id FROM entry_data_audit_event WHERE entry_id=$1',
          [entry],
        )
      ).rows,
    ).toEqual([]);
  });

  it('refuses a conflicting approval at submission and a free subset that conflicts before approval', async () => {
    const { pool, s, entry, portal, configure, consent } = await fixture();
    await consent();
    await configure({
      fields: { emergencyContact: { state: 'optional' } },
      changeRights: { phone: 'free', emergencyContact: 'approval' },
    });
    await pool.query(
      "UPDATE registration_group SET emergency_contact_name='Mara Test', emergency_contact_phone='222' WHERE id=$1",
      [s.group.id],
    );
    for (const changes of [
      { emergencyContact: { name: 'Erika Test', phone: '333' } },
      { phone: '222', emergencyContact: { name: 'Mara Test', phone: '333' } },
    ])
      expect(
        await portal.submitChanges(s.ctx, token, entry, changes),
      ).toMatchObject({ result: 'refused' });
    expect(
      (
        await pool.query('SELECT phone FROM registration_group WHERE id=$1', [
          s.group.id,
        ])
      ).rows[0].phone,
    ).toBe('111');
    expect(
      (
        await pool.query(
          'SELECT id FROM entry_change_request WHERE entry_id=$1',
          [entry],
        )
      ).rows,
    ).toEqual([]);
  });

  it('rolls back free data and audit when filing an approval fails', async () => {
    const { db, pool, s, entry } = await fixture();
    const failingDb = new Proxy(db, {
      get(target, property) {
        if (property === 'transaction')
          return (run: Parameters<typeof db.transaction>[0]) =>
            db.transaction(async (tx) => {
              const proxy = new Proxy(tx, {
                get(inner, key) {
                  if (key === 'insert')
                    return (table: unknown) => {
                      if (table === entryChangeRequests)
                        throw new Error('injected request write failure');
                      return inner.insert(
                        table as Parameters<typeof inner.insert>[0],
                      );
                    };
                  const value = Reflect.get(inner, key);
                  return typeof value === 'function'
                    ? value.bind(inner)
                    : value;
                },
              });
              return run(proxy);
            });
        const value = Reflect.get(target, property);
        return typeof value === 'function' ? value.bind(target) : value;
      },
    });
    const portal = createDriverPortalRepository(
      failingDb,
      staticCanonicalOrigin('https://entries.example.test'),
    );
    await expect(
      portal.submitChanges(s.ctx, token, entry, { phone: '222', make: 'BMW' }),
    ).rejects.toThrow('injected request write failure');
    expect(
      (
        await pool.query('SELECT phone FROM registration_group WHERE id=$1', [
          s.group.id,
        ])
      ).rows[0].phone,
    ).toBe('111');
    expect(
      (
        await pool.query(
          'SELECT id FROM entry_data_audit_event WHERE entry_id=$1',
          [entry],
        )
      ).rows,
    ).toEqual([]);
    expect(
      (
        await pool.query(
          'SELECT id FROM entry_change_request WHERE entry_id=$1',
          [entry],
        )
      ).rows,
    ).toEqual([]);
  });

  it('refuses stale approval after a newer office edit, without mail or data loss', async () => {
    const { db, pool, s, entry, portal, changes } = await fixture();
    await portal.submitChanges(s.ctx, token, entry, { displacement: 1800 });
    const [pending] = await changes.list(s.ctx, {
      entryId: entry,
      status: 'pending',
    });
    await createEntryDetailRepository(db).updateVehicle(
      s.ctx,
      entry,
      { displacementCc: 1900 },
      'office',
    );
    expect(
      await changes.decide(s.ctx, pending!.id, { accept: true }, 'office'),
    ).toEqual({ result: 'stale' });
    expect(
      (
        await pool.query('SELECT displacement_cc FROM vehicle WHERE id=$1', [
          s.vehicle.id,
        ])
      ).rows[0].displacement_cc,
    ).toBe(1900);
    expect(
      await changes.list(s.ctx, { entryId: entry, status: 'pending' }),
    ).toHaveLength(1);
    expect(
      (
        await pool.query(
          "SELECT id FROM email_outbox WHERE organization_id=$1 AND template_key='change-request-decided'",
          [s.org.id],
        )
      ).rows,
    ).toEqual([]);
  });

  it('rechecks health consent when the office accepts', async () => {
    const { pool, s, entry, portal, changes, configure, consent } =
      await fixture();
    await configure({
      fields: { bloodGroup: { state: 'optional' } },
      changeRights: { bloodGroup: 'approval' },
    });
    await consent();
    await portal.submitChanges(s.ctx, token, entry, { bloodGroup: 'A+' });
    const [pending] = await changes.list(s.ctx, {
      entryId: entry,
      status: 'pending',
    });
    await pool.query(
      "DELETE FROM consent_evidence WHERE registration_group_id=$1 AND text_key='health'",
      [s.group.id],
    );
    expect(
      await changes.decide(s.ctx, pending!.id, { accept: true }, 'office'),
    ).toEqual({ result: 'consent' });
    expect(
      (
        await pool.query(
          'SELECT blood_group FROM registration_group WHERE id=$1',
          [s.group.id],
        )
      ).rows[0].blood_group,
    ).toBeNull();
  });

  it.each([
    'driver-name',
    'driver-last-name',
    'driver-phone',
    'emergency-name',
    'passenger-name',
  ] as const)(
    'refuses a pending %s request when another participant changed meanwhile',
    async (scenario) => {
      const { pool, s, entry, portal, changes, configure, consent } =
        await fixture();
      await configure({
        fields: { emergencyContact: { state: 'optional' } },
        changeRights: {
          firstName: 'approval',
          lastName: 'approval',
          phone: 'approval',
          emergencyContact: 'approval',
        },
      });
      if (scenario === 'emergency-name') await consent();
      const request =
        scenario === 'driver-phone'
          ? { phone: '222' }
          : scenario === 'emergency-name'
            ? { emergencyContact: { name: 'Mara Test', phone: '333' } }
            : scenario === 'driver-last-name'
              ? { lastName: 'Mara' }
              : { firstName: 'Mara' };
      expect(
        await portal.submitChanges(s.ctx, token, entry, request),
      ).toMatchObject({
        result: 'ok',
        requested: [
          scenario === 'driver-phone'
            ? 'phone'
            : scenario === 'emergency-name'
              ? 'emergencyContact'
              : scenario === 'driver-last-name'
                ? 'lastName'
                : 'firstName',
        ],
      });
      const [pending] = await changes.list(s.ctx, {
        entryId: entry,
        status: 'pending',
      });
      if (scenario === 'driver-name')
        await pool.query(
          "UPDATE registration_group SET emergency_contact_name='Mara Test' WHERE id=$1",
          [s.group.id],
        );
      if (scenario === 'driver-last-name')
        await pool.query(
          "UPDATE registration_group SET emergency_contact_name='Erika Mara' WHERE id=$1",
          [s.group.id],
        );
      if (scenario === 'driver-phone')
        await pool.query(
          "UPDATE registration_group SET emergency_contact_phone='222' WHERE id=$1",
          [s.group.id],
        );
      if (scenario === 'emergency-name')
        await pool.query("UPDATE person SET first_name='Mara' WHERE id=$1", [
          s.person.id,
        ]);
      if (scenario === 'passenger-name')
        await pool.query(
          "INSERT INTO entry_passenger(organization_id,event_id,entry_id,first_name,last_name,source,created_by) VALUES($1,$2,$3,'Mara','Test','admin','office')",
          [s.org.id, s.event.id, entry],
        );
      expect(
        await changes.decide(s.ctx, pending!.id, { accept: true }, 'office'),
      ).toEqual({ result: 'stale' });
      expect(
        await changes.list(s.ctx, { entryId: entry, status: 'pending' }),
      ).toHaveLength(1);
      const unchanged = await pool.query(
        'SELECT p.first_name, p.last_name, g.phone, g.emergency_contact_name FROM registration_group g JOIN person p ON p.id=g.person_id WHERE g.id=$1',
        [s.group.id],
      );
      if (scenario !== 'emergency-name')
        expect(unchanged.rows[0].first_name).toBe('Erika');
      if (scenario === 'driver-last-name')
        expect(unchanged.rows[0].last_name).toBe('Test');
      if (scenario === 'driver-phone')
        expect(unchanged.rows[0].phone).toBe('111');
      if (scenario === 'emergency-name')
        expect(unchanged.rows[0].emergency_contact_name).toBeNull();
      expect(
        (
          await pool.query(
            "SELECT id FROM email_outbox WHERE organization_id=$1 AND template_key='change-request-decided'",
            [s.org.id],
          )
        ).rows,
      ).toEqual([]);
    },
  );

  it('erases pending and decided health values, history and stored mails even for deleted sibling entries', async () => {
    const { db, pool, s, entry, portal, changes, configure, consent } =
      await fixture();
    await configure({
      fields: { bloodGroup: { state: 'optional' } },
      changeRights: { bloodGroup: 'approval', emergencyContact: 'approval' },
    });
    await consent();
    const sibling = await s.addEntry('ok-1');
    await portal.submitChanges(s.ctx, token, sibling, { bloodGroup: 'A+' });
    const [accepted] = await changes.list(s.ctx, {
      entryId: sibling,
      status: 'pending',
    });
    await changes.decide(s.ctx, accepted!.id, { accept: true }, 'office');
    await portal.submitChanges(s.ctx, token, sibling, {
      emergencyContact: { name: 'Private Person', phone: '12345' },
    });
    const initialMail = await pool.query(
      "SELECT variables FROM email_outbox WHERE organization_id=$1 AND template_key='change-request-decided'",
      [s.org.id],
    );
    expect(initialMail.rows[0].variables).toMatchObject({
      oldValue: '–',
      newValue: '–',
    });
    // Simulate older versions that embedded health values in notification variables.
    await pool.query(
      "UPDATE email_outbox SET variables=variables || $2::jsonb WHERE organization_id=$1 AND template_key='change-request-decided'",
      [
        s.org.id,
        JSON.stringify({
          oldValue: 'A+',
          newValue: 'A+',
          reason: 'Private Person',
        }),
      ],
    );
    await createEntryDetailRepository(db).updateDriver(
      s.ctx,
      sibling,
      { bloodGroup: 'B+' },
      'office',
    );
    await pool.query(
      "UPDATE entry SET deleted_at=now(), deletion_reason='test deletion' WHERE id=$1",
      [sibling],
    );
    expect(await portal.deleteHealthData(s.ctx, token, entry)).toBe(true);
    const rows = await pool.query(
      'SELECT old_value,new_value,status,decision_reason FROM entry_change_request WHERE entry_id=$1',
      [sibling],
    );
    expect(rows.rows).toEqual(
      expect.arrayContaining([
        {
          old_value: null,
          new_value: null,
          status: 'accepted',
          decision_reason: null,
        },
        {
          old_value: null,
          new_value: null,
          status: 'withdrawn',
          decision_reason: null,
        },
      ]),
    );
    const audit = await pool.query(
      'SELECT changes FROM entry_data_audit_event WHERE entry_id=$1',
      [sibling],
    );
    const mail = await pool.query(
      "SELECT variables FROM email_outbox WHERE organization_id=$1 AND template_key='change-request-decided'",
      [s.org.id],
    );
    for (const secret of ['A+', 'B+', 'Private Person', '12345']) {
      expect(JSON.stringify(audit.rows)).not.toContain(secret);
      expect(JSON.stringify(mail.rows)).not.toContain(secret);
    }
    expect(
      await changes.decide(s.ctx, accepted!.id, { accept: true }, 'office'),
    ).toEqual({ result: 'not_found' });
  });

  it('allows health clearing despite required/hidden states and locked rights without consent', async () => {
    const { pool, s, entry, portal, configure } = await fixture();
    await pool.query(
      "UPDATE registration_group SET blood_group='A+', emergency_contact_name='Private', emergency_contact_phone='123' WHERE id=$1",
      [s.group.id],
    );
    await configure({
      fields: {
        bloodGroup: { state: 'hidden' },
        emergencyContact: { state: 'required' },
      },
      changeRights: { bloodGroup: 'locked', emergencyContact: 'locked' },
    });
    expect(
      await portal.submitChanges(s.ctx, token, entry, {
        bloodGroup: null,
        emergencyContact: { name: null, phone: null },
      }),
    ).toMatchObject({
      result: 'ok',
      applied: ['emergencyContact', 'bloodGroup'],
    });
  });
});

import { afterEach, describe, expect, it } from 'vitest';
import { staticCanonicalOrigin } from '@nennbox/core';
import { createDatabase } from './database-service.js';
import { createDriverPortalRepository } from './participants/access/driver-portal.js';
import { createEntryChangeRepository } from './entry-change-requests.js';
import { hashPersonalLinkToken } from './personal-link-token.js';
import { seedPaths } from './entry-status-path-fixture.js';

const url = process.env.NENNBOX_TEST_DATABASE_URL;
type Paths = Awaited<ReturnType<typeof seedPaths>>;
type Pool = Awaited<ReturnType<typeof createDatabase>>['pool'];
type Db = Awaited<ReturnType<typeof createDatabase>>['db'];

const tokenA = 'a'.repeat(48);
const tokenB = 'b'.repeat(48);
const cleanups: Array<() => Promise<void>> = [];
afterEach(async () => {
  while (cleanups.length) await cleanups.pop()!();
});

async function fixture() {
  const { db, pool } = await createDatabase(url!);
  cleanups.push(() => pool.end());
  const make = async (label: string, token: string) => {
    const s = await seedPaths(db, pool, label, { max: 10 });
    cleanups.push(() => s.cleanup());
    await pool.query(
      "INSERT INTO driver_portal_session(organization_id,event_id,registration_group_id,token_hash,expires_at,step_up_expires_at) VALUES($1,$2,$3,$4,now()+interval '1 hour',now()+interval '15 minutes')",
      [s.org.id, s.event.id, s.group.id, hashPersonalLinkToken(token)],
    );
    await pool.query(
      "UPDATE registration_group SET contact_email='fahrer@example.test', phone='111' WHERE id=$1",
      [s.group.id],
    );
    const entry = await s.addEntry('ok-1');
    return { s, entry };
  };
  const a = await make('change-a', tokenA);
  const b = await make('change-b', tokenB);
  return { db, pool, a, b };
}
const portal = (db: Db) =>
  createDriverPortalRepository(
    db,
    staticCanonicalOrigin('https://entries.example.test'),
  );
const setEventConfig = (pool: Pool, s: Paths, config: object) =>
  pool.query('UPDATE event SET registration_form_config=$2 WHERE id=$1', [
    s.event.id,
    JSON.stringify(config),
  ]);

describe.skipIf(!url)('change rights and change requests', () => {
  it('enforces the default rights on the server: name locked, phone free, vehicle with approval', async () => {
    const { db, pool, a } = await fixture();
    const result = await portal(db).submitChanges(a.s.ctx, tokenA, a.entry, {
      phone: '0171 2345678',
      make: 'BMW',
    });
    expect(result).toEqual({
      result: 'ok',
      applied: ['phone'],
      requested: ['make'],
      unchanged: [],
    });
    const stored = await pool.query(
      'SELECT g.phone, v.make FROM registration_group g, vehicle v WHERE g.id=$1 AND v.id=$2',
      [a.s.group.id, a.s.vehicle.id],
    );
    expect(stored.rows[0]).toEqual({ phone: '0171 2345678', make: 'Test' });
    const audit = await pool.query(
      "SELECT actor, changes FROM entry_data_audit_event WHERE entry_id=$1 AND subject='driver'",
      [a.entry],
    );
    expect(audit.rows).toEqual([
      expect.objectContaining({
        actor: 'driver-portal',
        changes: { phone: { from: '111', to: '0171 2345678' } },
      }),
    ]);
    const locked = await portal(db).submitChanges(a.s.ctx, tokenA, a.entry, {
      firstName: 'Mallory',
      phone: '999',
    });
    expect(locked).toEqual({
      result: 'refused',
      refused: [{ key: 'firstName', reason: 'locked' }],
    });
    // All or nothing: the allowed phone change in the refused request was not applied.
    expect(
      (
        await pool.query('SELECT phone FROM registration_group WHERE id=$1', [
          a.s.group.id,
        ])
      ).rows[0].phone,
    ).toBe('0171 2345678');
  });

  it('follows an event override of a single field and refuses unusable values', async () => {
    const { db, pool, a } = await fixture();
    await setEventConfig(pool, a.s, {
      changeRights: { phone: 'locked', city: 'approval', firstName: 'free' },
    });
    expect(
      await portal(db).submitChanges(a.s.ctx, tokenA, a.entry, { phone: '5' }),
    ).toEqual({
      result: 'refused',
      refused: [{ key: 'phone', reason: 'locked' }],
    });
    expect(
      await portal(db).submitChanges(a.s.ctx, tokenA, a.entry, { city: 'Ulm' }),
    ).toMatchObject({ result: 'ok', requested: ['city'] });
    expect(
      await portal(db).submitChanges(a.s.ctx, tokenA, a.entry, {
        year: 'not a year',
      }),
    ).toEqual({
      result: 'refused',
      refused: [{ key: 'year', reason: 'invalid' }],
    });
    // A field the form does not ask for stays out of reach.
    await setEventConfig(pool, a.s, {
      fields: { street: { state: 'hidden' } },
    });
    expect(
      await portal(db).submitChanges(a.s.ctx, tokenA, a.entry, {
        street: 'x 1',
      }),
    ).toEqual({
      result: 'refused',
      refused: [{ key: 'street', reason: 'hidden' }],
    });
  });

  it('keeps the old value until the office accepts, then applies it with a status mail and history', async () => {
    const { db, pool, a } = await fixture();
    const changes = createEntryChangeRepository(db);
    await portal(db).submitChanges(a.s.ctx, tokenA, a.entry, {
      displacement: 1800,
    });
    expect(
      (
        await pool.query('SELECT displacement_cc FROM vehicle WHERE id=$1', [
          a.s.vehicle.id,
        ])
      ).rows[0].displacement_cc,
    ).toBe(2100);
    const [pending] = await changes.list(a.s.ctx, {
      eventId: a.s.event.id,
      status: 'pending',
    });
    expect(pending).toMatchObject({
      fieldKey: 'displacement',
      oldValue: 2100,
      newValue: 1800,
      status: 'pending',
      participant: { name: 'Erika Test' },
    });
    expect(await changes.pendingCounts(a.s.ctx, a.s.event.id)).toEqual([
      expect.objectContaining({ entryId: a.entry, count: 1 }),
    ]);
    const decided = await changes.decide(
      a.s.ctx,
      pending!.id,
      { accept: true },
      'issuer|office-1',
    );
    expect(decided).toMatchObject({
      result: 'decided',
      change: { status: 'accepted' },
    });
    expect(
      (
        await pool.query('SELECT displacement_cc FROM vehicle WHERE id=$1', [
          a.s.vehicle.id,
        ])
      ).rows[0].displacement_cc,
    ).toBe(1800);
    const mail = await pool.query(
      "SELECT recipient, variables FROM email_outbox WHERE organization_id=$1 AND template_key='change-request-decided'",
      [a.s.org.id],
    );
    expect(mail.rows).toEqual([
      expect.objectContaining({
        recipient: 'fahrer@example.test',
        variables: expect.objectContaining({
          decision: 'freigegeben',
          fieldLabel: 'Hubraum',
          oldValue: '2100 ccm',
          newValue: '1800 ccm',
        }),
      }),
    ]);
    expect(
      await changes.decide(
        a.s.ctx,
        pending!.id,
        { accept: false, reason: 'x' },
        'issuer|office-1',
      ),
    ).toEqual({ result: 'already_decided' });
  });

  it('rejects with a reason, keeps the old value and tells the participant', async () => {
    const { db, pool, a } = await fixture();
    const changes = createEntryChangeRepository(db);
    await portal(db).submitChanges(a.s.ctx, tokenA, a.entry, { model: 'M3' });
    const [pending] = await changes.list(a.s.ctx, {
      entryId: a.entry,
      status: 'pending',
    });
    await changes.decide(
      a.s.ctx,
      pending!.id,
      { accept: false, reason: 'Passt nicht zu den Papieren' },
      'issuer|office-1',
    );
    expect(
      (
        await pool.query('SELECT model FROM vehicle WHERE id=$1', [
          a.s.vehicle.id,
        ])
      ).rows[0].model,
    ).toBe('Car');
    const mail = await pool.query(
      "SELECT variables FROM email_outbox WHERE organization_id=$1 AND template_key='change-request-decided'",
      [a.s.org.id],
    );
    expect(mail.rows[0].variables).toMatchObject({
      decision: 'abgelehnt',
      reason: 'Passt nicht zu den Papieren',
    });
  });

  it('replaces an open request for the same field with the newer one', async () => {
    const { db, a } = await fixture();
    const changes = createEntryChangeRepository(db);
    await portal(db).submitChanges(a.s.ctx, tokenA, a.entry, { year: 1970 });
    await portal(db).submitChanges(a.s.ctx, tokenA, a.entry, { year: 1971 });
    const open = await changes.list(a.s.ctx, {
      entryId: a.entry,
      status: 'pending',
    });
    expect(open).toHaveLength(1);
    expect(open[0]).toMatchObject({ newValue: 1971 });
  });

  it("never shows or decides another organization's requests", async () => {
    const { db, a, b } = await fixture();
    const changes = createEntryChangeRepository(db);
    await portal(db).submitChanges(a.s.ctx, tokenA, a.entry, { make: 'BMW' });
    const [mine] = await changes.list(a.s.ctx, { eventId: a.s.event.id });
    expect(await changes.list(b.s.ctx, { eventId: a.s.event.id })).toEqual([]);
    expect(await changes.list(b.s.ctx, { entryId: a.entry })).toEqual([]);
    expect(await changes.pendingCounts(b.s.ctx, a.s.event.id)).toEqual([]);
    expect(
      await changes.decide(b.s.ctx, mine!.id, { accept: true }, 'issuer|other'),
    ).toEqual({ result: 'not_found' });
    // Nor can the other organization's participant session reach or change this entry.
    expect(
      await portal(db).submitChanges(b.s.ctx, tokenB, a.entry, {
        make: 'Audi',
      }),
    ).toEqual({ result: 'not_found' });
    expect(
      await portal(db).submitChanges(a.s.ctx, tokenB, a.entry, {
        make: 'Audi',
      }),
    ).toEqual({ result: 'not_found' });
  });

  it('stores health data only with consent and deletes it on request, including its traces', async () => {
    const { db, pool, a } = await fixture();
    // Blood group is hidden unless the organization asks for it.
    await setEventConfig(pool, a.s, {
      fields: { bloodGroup: { state: 'optional' } },
    });
    expect(
      await portal(db).submitChanges(a.s.ctx, tokenA, a.entry, {
        bloodGroup: 'A+',
      }),
    ).toEqual({
      result: 'refused',
      refused: [{ key: 'bloodGroup', reason: 'consent' }],
    });
    await pool.query(
      "INSERT INTO consent_evidence(organization_id,event_id,registration_group_id,text_key,text_version,language,text_hash,accepted_at) VALUES($1,$2,$3,'health','1','de',$4,now())",
      [a.s.org.id, a.s.event.id, a.s.group.id, 'f'.repeat(64)],
    );
    expect(
      await portal(db).submitChanges(a.s.ctx, tokenA, a.entry, {
        bloodGroup: 'A+',
        emergencyContact: { name: 'Max Notfall', phone: '0151 1' },
      }),
    ).toMatchObject({
      result: 'ok',
      applied: ['emergencyContact', 'bloodGroup'],
    });
    expect(await portal(db).deleteHealthData(a.s.ctx, tokenA, a.entry)).toBe(
      true,
    );
    const group = await pool.query(
      'SELECT blood_group, emergency_contact_name, emergency_contact_phone FROM registration_group WHERE id=$1',
      [a.s.group.id],
    );
    expect(group.rows[0]).toEqual({
      blood_group: null,
      emergency_contact_name: null,
      emergency_contact_phone: null,
    });
    const audit = await pool.query(
      'SELECT changes FROM entry_data_audit_event WHERE entry_id=$1',
      [a.entry],
    );
    expect(JSON.stringify(audit.rows)).not.toContain('A+');
    expect(JSON.stringify(audit.rows)).not.toContain('Max Notfall');
  });
});

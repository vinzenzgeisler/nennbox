import { and, eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  createDatabase,
  migrate,
  events,
  organizations,
  registrationGroups,
  people,
  entries,
  vehicles,
  entryDocuments,
  invoices,
  invoicePayments,
  emailOutbox,
  eventRetentionCorrespondence,
  eventRetentionObjects,
  entryDataAuditEvents,
  retentionAccountingIdentity,
  expireLegalPersonalData,
} from './index.js';
import { createEventRetentionRepository } from './event-retention.js';
import {
  memoryFixture,
  adminContext,
  publicContext,
} from './participants/memory/participant-memory-fixture.js';

const url = process.env.NENNBOX_TEST_DATABASE_URL;
describe.skipIf(!url)('event retention PostgreSQL integration', () => {
  let handle: Awaited<ReturnType<typeof createDatabase>>;
  const orgs: string[] = [];
  let clock = new Date('2027-06-02T12:00:00Z');
  const repository = () =>
    createEventRetentionRepository(handle.db, { now: () => clock });
  beforeAll(async () => {
    await migrate(url!);
    handle = await createDatabase(url!);
  }, 60_000);
  afterAll(async () => {
    if (!handle) return;
    try {
      for (const org of orgs) {
        await handle.db
          .delete(eventRetentionObjects)
          .where(eq(eventRetentionObjects.organizationId, org));
        await handle.db
          .delete(eventRetentionCorrespondence)
          .where(eq(eventRetentionCorrespondence.organizationId, org));
        await handle.db.delete(events).where(eq(events.organizationId, org));
        await handle.db.delete(organizations).where(eq(organizations.id, org));
      }
    } finally {
      await handle.pool.end();
    }
  });
  const fixture = () => memoryFixture(handle.db, orgs);
  it('isolates tenants, applies DB/core bounds and never erases before the calendar deadline', async () => {
    const f = fixture();
    const a = await f.tenant('retention-A');
    const b = await f.tenant('retention-B');
    const repo = repository();
    expect(
      await repo.preview(adminContext(b.org.id), a.past.event.id),
    ).toBeNull();
    expect(
      await repo.erase(adminContext(b.org.id), a.past.event.id),
    ).toBeNull();
    await expect(repo.configure(publicContext(a.org.id), 12)).rejects.toThrow();
    await expect(repo.configure(adminContext(a.org.id), 2)).rejects.toThrow();
    await expect(
      handle.db.execute(
        sql`update organization set participant_retention_months = 37 where id = ${a.org.id}`,
      ),
    ).rejects.toThrow();
    await repo.configure(adminContext(a.org.id), 36);
    expect(
      (await repo.preview(adminContext(a.org.id), a.past.event.id))
        ?.participantDeleteOn,
    ).toBe('2029-06-02');
    expect(
      (await repo.preview(adminContext(b.org.id), b.past.event.id))
        ?.participantMonths,
    ).toBe(12);
    clock = new Date('2027-06-01T12:00:00Z');
    await repo.erase(adminContext(b.org.id), b.past.event.id);
    expect(
      (await repo.preview(adminContext(b.org.id), b.past.event.id))?.erasedAt,
    ).toBeNull();
  });
  it('shares the dry-run/execution planner, keeps the legal ledger and severs reused person/vehicle links', async () => {
    clock = new Date('2027-06-02T12:00:00Z');
    const f = fixture();
    const t = await f.tenant('retention-erase');
    const r = await f.registration(t, {
      email: 'same@example.test',
      passenger: true,
    });
    const future = await f.registration(t, {
      email: 'same@example.test',
      event: 'next',
    });
    // Same physical vehicle reused at a later event must survive too.
    await handle.db
      .update(entries)
      .set({ vehicleId: r.vehicle.id })
      .where(eq(entries.id, future.entry.id));
    await f.document(t, r.entry.id, null);
    await handle.db.insert(entryDataAuditEvents).values({
      organizationId: t.org.id,
      entryId: r.entry.id,
      subject: 'driver',
      changes: { firstName: { from: 'PII', to: 'Alex' } },
      actor: 'office@example.test',
    });
    const [invoice] = await handle.db
      .insert(invoices)
      .values({
        organizationId: t.org.id,
        eventId: t.past.event.id,
        registrationGroupId: r.group.id,
        totalCents: 10000,
        currency: 'EUR',
        paymentReference: crypto.randomUUID(),
        status: 'paid',
      })
      .returning();
    await handle.db.insert(invoicePayments).values({
      organizationId: t.org.id,
      invoiceId: invoice!.id,
      amountCents: 10000,
      actor: 'admin',
      reason: 'Private Driver paid cash',
    });
    await handle.db.insert(emailOutbox).values({
      organizationId: t.org.id,
      eventId: t.past.event.id,
      registrationGroupId: r.group.id,
      templateKey: 'payment-received',
      templateVersion: 1,
      locale: 'de',
      recipient: 'same@example.test',
      idempotencyKey: crypto.randomUUID(),
      status: 'sent',
      sentAt: new Date('2026-06-02T12:00:00Z'),
      variables: { amount: '100 EUR' },
    });
    const ctx = adminContext(t.org.id);
    const repo = repository();
    const plan = await repo.preview(ctx, t.past.event.id);
    expect(plan?.counts).toMatchObject({ entries: 1, groups: 1, documents: 1 });
    expect(await repo.erase(ctx, t.past.event.id)).toEqual(plan);
    expect((await repo.preview(ctx, t.past.event.id))?.erasedAt).not.toBeNull();
    const [group] = await handle.db
      .select()
      .from(registrationGroups)
      .where(eq(registrationGroups.id, r.group.id));
    expect(group?.contactEmail).toBeNull();
    expect(group?.personId).not.toBe(r.person.id);
    const [original] = await handle.db
      .select()
      .from(people)
      .where(eq(people.id, r.person.id));
    expect(original?.email).toBe('same@example.test');
    const [vehicle] = await handle.db
      .select()
      .from(vehicles)
      .where(eq(vehicles.id, r.vehicle.id));
    expect(vehicle?.make).toBe(r.vehicle.make);
    expect(
      await handle.db
        .select()
        .from(entryDocuments)
        .where(eq(entryDocuments.entryId, r.entry.id)),
    ).toHaveLength(0);
    expect(
      await handle.db
        .select()
        .from(invoices)
        .where(eq(invoices.id, invoice!.id)),
    ).toHaveLength(1);
    expect(
      await handle.db
        .select()
        .from(invoicePayments)
        .where(eq(invoicePayments.invoiceId, invoice!.id)),
    ).toHaveLength(1);
    const [posting] = await handle.db
      .select()
      .from(invoicePayments)
      .where(eq(invoicePayments.invoiceId, invoice!.id));
    expect(posting?.reason).toBe('[erased]');
    expect(posting?.amountCents).toBe(10000);
    const [legalIdentity] = await handle.db
      .select()
      .from(retentionAccountingIdentity)
      .where(eq(retentionAccountingIdentity.invoiceId, invoice!.id));
    expect(legalIdentity?.name).toContain('Alex');
    expect(legalIdentity?.retainUntil.getUTCFullYear()).toBe(
      invoice!.createdAt.getUTCFullYear() + 11,
    );
    await expireLegalPersonalData(handle.db, t.org.id);
    expect(
      await handle.db
        .select()
        .from(retentionAccountingIdentity)
        .where(eq(retentionAccountingIdentity.invoiceId, invoice!.id)),
    ).toHaveLength(1);
    const [correspondence] = await handle.db
      .select()
      .from(eventRetentionCorrespondence)
      .where(eq(eventRetentionCorrespondence.organizationId, t.org.id));
    expect(correspondence?.retainUntil.toISOString()).toBe(
      '2033-01-01T00:00:00.000Z',
    );
    const [audit] = await handle.db
      .select()
      .from(entryDataAuditEvents)
      .where(eq(entryDataAuditEvents.entryId, r.entry.id));
    expect(audit?.changes).toEqual({});
    expect(audit?.actor).not.toContain('@');
    const before = await handle.db
      .select()
      .from(people)
      .where(eq(people.organizationId, t.org.id));
    await Promise.all([
      repo.erase(ctx, t.past.event.id),
      repo.erase(ctx, t.past.event.id),
    ]);
    expect(
      await handle.db
        .select()
        .from(people)
        .where(eq(people.organizationId, t.org.id)),
    ).toHaveLength(before.length);
    // Fenced leases prevent stale completions and cross-tenant cleanup.
    const [claim] = await repo.claimObjects(ctx);
    expect(claim).toBeDefined();
    expect(await repo.claimObjects(ctx)).toHaveLength(0);
    await repo.completeObject(
      adminContext(crypto.randomUUID()),
      claim!.objectId,
      claim!.claimToken,
    );
    await repo.completeObject(ctx, claim!.objectId, crypto.randomUUID());
    expect(
      await handle.db
        .select()
        .from(eventRetentionObjects)
        .where(
          and(
            eq(eventRetentionObjects.organizationId, t.org.id),
            eq(eventRetentionObjects.objectId, claim!.objectId),
          ),
        ),
    ).toHaveLength(1);
    await repo.releaseObject(ctx, claim!.objectId, claim!.claimToken);
    const [retry] = await repo.claimObjects(ctx);
    expect(retry?.claimToken).not.toBe(claim?.claimToken);
    await repo.completeObject(ctx, retry!.objectId, retry!.claimToken);
    expect(await repo.claimObjects(ctx)).toHaveLength(0);
  });
  it('skips an operational writer and only marks the phase after its event lock is released', async () => {
    clock = new Date('2027-06-02T12:00:00Z');
    const t = await fixture().tenant('retention-writer');
    const ctx = adminContext(t.org.id);
    const repo = repository();
    let release!: () => void;
    let acquired!: () => void;
    const lockReady = new Promise<void>((resolve) => {
      acquired = resolve;
    });
    const finish = new Promise<void>((resolve) => {
      release = resolve;
    });
    const writer = handle.db.transaction(async (tx) => {
      await tx.execute(
        sql`select id from event where organization_id = ${t.org.id} and id = ${t.past.event.id} for share`,
      );
      acquired();
      await finish;
    });
    try {
      await lockReady;
      expect(await repo.erase(ctx, t.past.event.id)).toBeNull();
      expect((await repo.preview(ctx, t.past.event.id))?.erasedAt).toBeNull();
    } finally {
      release();
      await writer;
    }
    await repo.erase(ctx, t.past.event.id);
    expect((await repo.preview(ctx, t.past.event.id))?.erasedAt).not.toBeNull();
  });
  it('serializes shared-person erasure across different expired events without leaving original identities', async () => {
    clock = new Date('2027-06-02T12:00:00Z');
    const f = fixture();
    const t = await f.tenant('retention-cross-event');
    const a = await f.registration(t, { email: 'shared@example.test' });
    const b = await f.registration(t, {
      email: 'shared@example.test',
      event: 'next',
    });
    await handle.db
      .update(events)
      .set({ startsOn: '2026-06-01', endsOn: '2026-06-02' })
      .where(eq(events.id, t.next.event.id));
    await handle.db
      .update(entries)
      .set({ vehicleId: a.vehicle.id })
      .where(eq(entries.id, b.entry.id));
    const repo = repository();
    const ctx = adminContext(t.org.id);
    await Promise.all([
      repo.erase(ctx, t.past.event.id),
      repo.erase(ctx, t.next.event.id),
    ]);
    // A skipped tenant claim is rediscovered and resumed by the next pass.
    for (const id of await repo.dueEvents(ctx)) await repo.erase(ctx, id);
    const [person] = await handle.db
      .select()
      .from(people)
      .where(eq(people.id, a.person.id));
    const [vehicle] = await handle.db
      .select()
      .from(vehicles)
      .where(eq(vehicles.id, a.vehicle.id));
    expect(person?.email).toBeNull();
    expect(person?.firstName).toBe('[erased]');
    expect(vehicle?.make).toBe('[erased]');
  });
  it('erases health after 14 days while keeping participant data until its independent deadline', async () => {
    const f = fixture();
    const t = await f.tenant('retention-health');
    const r = await f.registration(t, {
      email: 'health@example.test',
      passenger: true,
    });
    await handle.db
      .update(registrationGroups)
      .set({
        bloodGroup: 'A+',
        emergencyContactName: 'Private',
        emergencyContactPhone: '123',
      })
      .where(eq(registrationGroups.id, r.group.id));
    clock = new Date('2026-06-15T12:00:00Z');
    const repo = repository();
    const ctx = adminContext(t.org.id);
    await repo.erase(ctx, t.past.event.id);
    expect(
      (await repo.preview(ctx, t.past.event.id))?.healthErasedAt,
    ).toBeNull();
    clock = new Date('2026-06-16T12:00:00Z');
    await repo.erase(ctx, t.past.event.id);
    const [group] = await handle.db
      .select()
      .from(registrationGroups)
      .where(eq(registrationGroups.id, r.group.id));
    expect(group?.bloodGroup).toBeNull();
    expect(group?.emergencyContactName).toBeNull();
    expect(group?.contactEmail).toBe('health@example.test');
    await expect(
      handle.db.execute(sql`insert into registration_form_draft
      (organization_id,event_id,email_normalized,recipient_email,language,draft_data,resume_token_hash,expires_at)
      values (${t.org.id},${t.past.event.id},'draft@example.test','draft@example.test','de',
        '{"bloodGroup":"A+"}'::jsonb,${crypto.randomUUID()},now()+interval '1 day')`),
    ).rejects.toThrow();

    expect((await repo.preview(ctx, t.past.event.id))?.erasedAt).toBeNull();
    expect(await repo.dueEvents(ctx)).not.toContain(t.past.event.id);
    await expect(
      handle.db
        .update(registrationGroups)
        .set({ bloodGroup: 'B+' })
        .where(eq(registrationGroups.id, r.group.id)),
    ).rejects.toThrow();
    await expect(
      handle.db
        .execute(sql`insert into entry_change_request(organization_id,event_id,entry_id,field_key,new_value,requested_by)
      values (${t.org.id},${t.past.event.id},${r.entry.id},'bloodGroup','"B+"'::jsonb,'portal')`),
    ).rejects.toThrow();
    await repo.erase(ctx, t.past.event.id);
    const [stillErased] = await handle.db
      .select()
      .from(registrationGroups)
      .where(eq(registrationGroups.id, r.group.id));
    expect(stillErased?.bloodGroup).toBeNull();
  });
  it('erases an archived event but defers physical deletion while a later event shares its document', async () => {
    clock = new Date('2027-06-02T12:00:00Z');
    const f = fixture();
    const t = await f.tenant('retention-archive');
    const old = await f.registration(t, { email: 'old@example.test' });
    const next = await f.registration(t, {
      email: 'new@example.test',
      event: 'next',
    });
    const source = await f.document(t, old.entry.id, null);
    const shared = await f.document(t, next.entry.id, null);
    await handle.db
      .update(entryDocuments)
      .set({ objectId: source.objectId })
      .where(eq(entryDocuments.id, shared.id));
    await handle.db
      .update(events)
      .set({ status: 'archived' })
      .where(eq(events.id, t.past.event.id));
    const ctx = adminContext(t.org.id);
    const repo = repository();
    await repo.erase(ctx, t.past.event.id);
    expect((await repo.preview(ctx, t.past.event.id))?.erasedAt).not.toBeNull();
    const [person] = await handle.db
      .select()
      .from(people)
      .where(eq(people.id, old.person.id));
    expect(person?.email).toBeNull();
    expect(person?.firstName).toBe('[erased]');
    expect(await repo.claimObjects(ctx)).toHaveLength(0);
    await handle.db
      .delete(entryDocuments)
      .where(eq(entryDocuments.id, shared.id));
    expect(await repo.claimObjects(ctx)).toHaveLength(1);
    // Test cleanup is an explicit maintenance operation too.
    await handle.db.transaction(async (tx) => {
      await tx.execute(
        sql`select set_config('app.event_maintenance','on',true)`,
      );
      await tx
        .update(events)
        .set({ status: 'closed' })
        .where(eq(events.id, t.past.event.id));
    });
  });
});

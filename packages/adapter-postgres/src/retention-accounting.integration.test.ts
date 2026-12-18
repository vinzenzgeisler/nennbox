import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  createDatabase,
  migrate,
  organizations,
  invoices,
  invoicePayments,
  people,
  registrationGroups,
  retentionAccountingIdentity,
  emailOutbox,
  eventRetentionCorrespondence,
} from './index.js';
import {
  memoryFixture,
  adminContext,
} from './participants/memory/participant-memory-fixture.js';
import { createEventRetentionRepository } from './event-retention.js';
import { expireLegalPersonalData } from './retention-accounting.js';

const url = process.env.NENNBOX_TEST_DATABASE_URL;
describe.skipIf(!url)('accounting privacy regression', () => {
  let handle: Awaited<ReturnType<typeof createDatabase>>;
  const orgs: string[] = [];
  beforeAll(async () => {
    await migrate(url!);
    handle = await createDatabase(url!);
  }, 60_000);
  afterAll(async () => {
    if (!handle) return;
    try {
      await handle.db.transaction(async (tx) => {
        await tx.execute(
          sql`select set_config('app.event_maintenance','on',true)`,
        );
        for (const org of orgs) {
          for (const table of [
            'event_retention_correspondence',
            'event_retention_object',
            'email_outbox',
            'event',
          ]) {
            await tx.execute(
              sql`delete from ${sql.identifier(table)} where organization_id = ${org}`,
            );
          }
          await tx.delete(organizations).where(eq(organizations.id, org));
        }
      });
    } finally {
      await handle.pool.end();
    }
  });

  async function fixture(name: string, createdAt = new Date()) {
    const f = memoryFixture(handle.db, orgs);
    const t = await f.tenant(name);
    const r = await f.registration(t, { email: 'payer@example.test' });
    await handle.db
      .update(registrationGroups)
      .set({
        street: 'Issuance Street 1',
        postalCode: '12345',
        city: 'Issuance City',
      })
      .where(eq(registrationGroups.id, r.group.id));
    const [invoice] = await handle.db
      .insert(invoices)
      .values({
        organizationId: t.org.id,
        eventId: t.past.event.id,
        registrationGroupId: r.group.id,
        totalCents: 10000,
        currency: 'EUR',
        paymentReference: crypto.randomUUID(),
        createdAt,
      })
      .returning();
    return { t, r, invoice: invoice! };
  }

  it('captures immutable payer name/address on issuance, not later participant erasure', async () => {
    const { t, r, invoice } = await fixture('accounting-snapshot');
    const original = await handle.db
      .select()
      .from(retentionAccountingIdentity)
      .where(eq(retentionAccountingIdentity.invoiceId, invoice.id));
    expect(original).toHaveLength(1);
    expect(original[0]).toMatchObject({
      name: r.person.firstName + ' ' + r.person.lastName,
      street: 'Issuance Street 1',
      postalCode: '12345',
      city: 'Issuance City',
      captureSource: 'issuance',
    });
    expect(original[0]!.retainUntil.toISOString()).toBe(
      `${invoice.createdAt.getUTCFullYear() + 11}-01-01T00:00:00.000Z`,
    );
    await handle.db
      .update(people)
      .set({ firstName: 'Changed later' })
      .where(eq(people.id, r.person.id));
    await handle.db
      .update(registrationGroups)
      .set({ street: 'Changed later', city: 'Changed later' })
      .where(eq(registrationGroups.id, r.group.id));
    const repo = createEventRetentionRepository(handle.db, {
      now: () => new Date('2027-06-02T12:00:00Z'),
    });
    await repo.erase(adminContext(t.org.id), t.past.event.id);
    expect(
      await handle.db
        .select()
        .from(retentionAccountingIdentity)
        .where(eq(retentionAccountingIdentity.invoiceId, invoice.id)),
    ).toEqual(original);
  });

  it('keeps only financial facts from real refund-shaped letters and applies UTC year+7', async () => {
    const { t, r } = await fixture('accounting-letters');
    await handle.db.insert(emailOutbox).values({
      organizationId: t.org.id,
      eventId: t.past.event.id,
      registrationGroupId: r.group.id,
      templateKey: 'refund',
      templateVersion: 1,
      locale: 'de',
      recipient: 'payer@example.test',
      idempotencyKey: crypto.randomUUID(),
      status: 'sent',
      sentAt: new Date('2026-12-31T23:59:59Z'),
      variables: {
        amount: '100,00 €',
        paymentReference: 'NB-12345',
        recipientName: 'Private Payer',
        eventName: 'Private Event',
        reason: 'HEALTH_PRIVATE_REASON',
        bloodGroup: 'A+',
        portalUrl: '/events/private/my-entry',
        className: 'Private Class',
        startNumber: '42',
        unexpected: 'PRIVATE',
      },
    });
    const repo = createEventRetentionRepository(handle.db, {
      now: () => new Date('2027-06-02T12:00:00Z'),
    });
    await repo.erase(adminContext(t.org.id), t.past.event.id);
    const [letter] = await handle.db
      .select()
      .from(eventRetentionCorrespondence)
      .where(eq(eventRetentionCorrespondence.organizationId, t.org.id));
    expect(letter!.variables).toEqual({
      amount: '100,00 €',
      paymentReference: 'NB-12345',
      recipientName: 'Private Payer',
      eventName: 'Private Event',
    });
    expect(letter!.retainUntil.toISOString()).toBe('2033-01-01T00:00:00.000Z');
    await handle.db
      .execute(sql`update event_retention_correspondence set retain_until = now()
      where organization_id = ${t.org.id}`);
    await expireLegalPersonalData(handle.db, t.org.id);
    expect(
      await handle.db
        .select()
        .from(eventRetentionCorrespondence)
        .where(eq(eventRetentionCorrespondence.organizationId, t.org.id)),
    ).toHaveLength(0);
  });

  it('never recreates already expired financial letters at participant erasure', async () => {
    const { t, r } = await fixture('accounting-expired-letter');
    const year = new Date().getUTCFullYear();
    await handle.db.insert(emailOutbox).values({
      organizationId: t.org.id,
      eventId: t.past.event.id,
      registrationGroupId: r.group.id,
      templateKey: 'refund',
      templateVersion: 1,
      locale: 'de',
      recipient: 'payer@example.test',
      idempotencyKey: crypto.randomUUID(),
      status: 'sent',
      sentAt: new Date(`${year - 7}-12-31T23:59:59Z`),
      variables: { amount: '100 EUR', reason: 'HEALTH_PRIVATE_REASON' },
    });
    const repo = createEventRetentionRepository(handle.db, {
      now: () => new Date('2027-06-02T12:00:00Z'),
    });
    await repo.erase(adminContext(t.org.id), t.past.event.id);
    expect(
      await handle.db
        .select()
        .from(eventRetentionCorrespondence)
        .where(eq(eventRetentionCorrespondence.organizationId, t.org.id)),
    ).toHaveLength(0);
  });

  it('expires every provider bridge with accounting, independently of identity rows, preserving tenant and ledger', async () => {
    const year = new Date().getUTCFullYear();
    const old = await fixture(
      'accounting-expired',
      new Date(`${year - 11}-12-31T23:59:59Z`),
    );
    const live = await fixture(
      'accounting-live',
      new Date(`${year - 10}-01-01T00:00:00Z`),
    );
    const other = await fixture(
      'accounting-other',
      new Date(`${year - 11}-01-01T00:00:00Z`),
    );
    for (const f of [old, live, other]) {
      const org = f.t.org.id;
      const id = f.invoice.id;
      await handle.db.insert(invoicePayments).values({
        organizationId: org,
        invoiceId: id,
        amountCents: 10000,
        method: 'online',
        actor: 'payer@example.test',
        reason: 'private',
        providerPaymentId: 'pi_private',
        providerRefundId: 're_private',
      });
      await handle.db.execute(sql`insert into payment_checkout_session
        (organization_id,invoice_id,provider,provider_session_id,url)
        values (${org},${id},'stripe','cs_private','https://checkout.stripe.test/private')`);
      await handle.db.execute(sql`insert into payment_provider_event
        (organization_id,invoice_id,provider,provider_event_id,outcome,amount_cents,currency,provider_payment_id)
        values (${org},${id},'stripe','evt_private','succeeded',10000,'EUR','pi_private')`);
      await handle.db.execute(sql`insert into payment_refund_reservation
        (organization_id,invoice_id,provider_payment_id,idempotency_key,source,amount_cents,provider_refund_id)
        values (${org},${id},'pi_private','idempotency_private','manual',1000,'re_private')`);
      await handle.db.execute(sql`insert into payment_refund_intent
        (organization_id,invoice_id,entry_id,trigger,failure)
        values (${org},${id},${f.r.entry.id},'withdrawn','private provider failure')`);
    }
    // Existing identities expire together; absent snapshots cannot prevent identifier expiry.
    await handle.db.execute(sql`insert into retention_accounting_identity
      (organization_id,invoice_id,name,retain_until)
      values (${old.t.org.id},${old.invoice.id},'Legacy Payer',now())`);
    await handle.db.execute(
      sql`update event set status = 'archived' where id = ${old.t.past.event.id}`,
    );
    await expireLegalPersonalData(handle.db, old.t.org.id);
    await expireLegalPersonalData(handle.db, live.t.org.id);
    for (const table of [
      'payment_checkout_session',
      'payment_provider_event',
      'payment_refund_reservation',
      'payment_refund_intent',
    ]) {
      const rows = await handle.db.execute<{ organization_id: string }>(
        sql`select organization_id from ${sql.identifier(table)} where organization_id in (${old.t.org.id},${live.t.org.id},${other.t.org.id})`,
      );
      expect(rows.rows.map((r) => r.organization_id).sort()).toEqual(
        [live.t.org.id, other.t.org.id].sort(),
      );
    }
    const [ledger] = await handle.db
      .select()
      .from(invoicePayments)
      .where(eq(invoicePayments.invoiceId, old.invoice.id));
    expect(ledger).toMatchObject({
      amountCents: 10000,
      method: 'online',
      providerPaymentId: null,
      providerRefundId: null,
      actor: 'retention',
      reason: '[erased]',
    });
    const [invoice] = await handle.db
      .select()
      .from(invoices)
      .where(eq(invoices.id, old.invoice.id));
    expect(invoice!.paymentReference).toBe('retention:' + old.invoice.id);
    expect(invoice!.totalCents).toBe(10000);
    expect(
      await handle.db
        .select()
        .from(retentionAccountingIdentity)
        .where(eq(retentionAccountingIdentity.invoiceId, old.invoice.id)),
    ).toHaveLength(0);
    // Replays do not recreate snapshots or identifiers, even without participant erasure.
    await expireLegalPersonalData(handle.db, old.t.org.id);
    await handle.db.transaction(async (tx) => {
      await tx.execute(
        sql`select set_config('app.event_maintenance','on',true)`,
      );
      await tx.execute(
        sql`update event set status = 'closed' where id = ${old.t.past.event.id}`,
      );
    });
  });
});

import { beforeAll, describe, expect, it } from 'vitest';
import { sql } from 'drizzle-orm';
import { createRequestContext, organizationId } from '@nennbox/core';
import { createDatabase, migrate } from '../../database-service.js';
import { workbasketSeed } from '../../workbasket-test-fixture.js';
import { createCashDeskRepository } from './cash-desk.js';
import { createInvoicePaymentRepository } from '../billing-payments.js';
import { retainAccountingIdentity } from '../../retention-accounting.js';
import { invoices } from '../../schema/billing.js';
const url = process.env.NENNBOX_TEST_DATABASE_URL;
describe.skipIf(!url)('cash station', () => {
  beforeAll(async () => {
    await migrate(url!);
  });
  async function setup() {
    const { db, pool } = await createDatabase(url!);
    const a = await workbasketSeed(db)('cash');
    const ctx = createRequestContext({
      deploymentMode: 'cloud',
      organizationId: organizationId(a.org.id),
      permissions: new Set(['payment:write']),
      capabilities: new Set(),
      correlationId: 'test',
    });
    await db.execute(
      sql`update event set registration_form_config = '{"payments":{"onSite":true}}'::jsonb where id = ${a.event.id}`,
    );
    const [invoice] = await db
      .insert(invoices)
      .values({
        organizationId: a.org.id,
        eventId: a.event.id,
        registrationGroupId: a.group.id,
        totalCents: 10000,
        currency: 'EUR',
        paymentReference: crypto.randomUUID(),
      })
      .returning();
    return {
      db,
      pool,
      a,
      ctx,
      invoice: invoice!,
      cash: createCashDeskRepository(db),
    };
  }
  it('nets corrections before close and freezes the report afterwards', async () => {
    const { db, pool, a, ctx, invoice, cash } = await setup();
    try {
      const session = await cash.open(ctx, a.event.id, 'one', 'Kasse');
      const payment = await cash.book(ctx, a.event.id, session.id, 'one', {
        invoiceId: invoice.id,
        method: 'cash',
        expectedOpenCents: 10000,
      });
      await createInvoicePaymentRepository(db).correct(
        ctx,
        payment.paymentId,
        'one',
        'Falsch gebucht',
      );
      expect(
        (await cash.list(ctx, a.event.id, 'one'))!.sessions[0]!.cashCents,
      ).toBe(0);
      expect(
        await cash.close(ctx, a.event.id, session.id, 'one', 0),
      ).toMatchObject({ cashCents: 0, differenceCents: 0 });
    } finally {
      await pool.end();
    }
  });
  it('does not alter closed totals for later corrections', async () => {
    const { db, pool, a, ctx, invoice, cash } = await setup();
    try {
      const session = await cash.open(ctx, a.event.id, 'one', 'Kasse');
      const payment = await cash.book(ctx, a.event.id, session.id, 'one', {
        invoiceId: invoice.id,
        method: 'cash',
        expectedOpenCents: 10000,
      });
      await cash.close(ctx, a.event.id, session.id, 'one', 10000);
      await createInvoicePaymentRepository(db).correct(
        ctx,
        payment.paymentId,
        'one',
        'Spätere Korrektur',
      );
      expect(
        (await cash.list(ctx, a.event.id, 'one'))!.sessions[0],
      ).toMatchObject({
        cashCents: 10000,
        differenceCents: 0,
        payments: [{ reversedCents: 0 }],
      });
    } finally {
      await pool.end();
    }
  });
  it('includes opening float in cash expected and rejects negative float', async () => {
    const { pool, a, ctx, cash } = await setup();
    try {
      await expect(
        cash.open(ctx, a.event.id, 'invalid', 'Kasse', -1),
      ).rejects.toThrow('invalid');
      const session = await cash.open(ctx, a.event.id, 'one', 'Kasse', 2500);
      expect(session).toMatchObject({
        openingCashCents: 2500,
        cashCents: 2500,
      });
      expect(
        await cash.close(ctx, a.event.id, session.id, 'one', 2400),
      ).toMatchObject({ cashCents: 2500, differenceCents: -100 });
    } finally {
      await pool.end();
    }
  });
  it('exposes other and anonymized reports only to accounting readers', async () => {
    const { db, pool, a, ctx, cash } = await setup();
    try {
      const session = await cash.open(ctx, a.event.id, 'other', 'Kasse');
      await cash.close(ctx, a.event.id, session.id, 'other', 0);
      await expect(cash.reports(ctx, a.event.id)).rejects.toThrow('forbidden');
      const reader = { ...ctx, permissions: new Set(['payment:refund']) };
      expect(
        (await cash.reports(reader, a.event.id))!.sessions.map((s) => s.id),
      ).toContain(session.id);
      await db.transaction(async (tx) => {
        await tx.execute(
          sql`select set_config('app.event_maintenance','on',true)`,
        );
        await retainAccountingIdentity(tx, a.org.id, a.event.id);
      });
      expect(
        (await cash.reports(reader, a.event.id))!.sessions[0],
      ).toMatchObject({ id: session.id, label: '[erased]' });
    } finally {
      await pool.end();
    }
  });
  it('rejects preclosed inserts and fabricated snapshots', async () => {
    const { db, pool, a, ctx, cash } = await setup();
    try {
      await expect(
        db.execute(
          sql`insert into cash_session (organization_id,event_id,actor,label,closed_at,cash_cents,card_cents,counted_cash_cents,difference_cents) values (${a.org.id},${a.event.id},'one','Kasse',now(),0,0,0,0)`,
        ),
      ).rejects.toThrow();
      const session = await cash.open(ctx, a.event.id, 'two', 'Kasse');
      await expect(
        db.execute(
          sql`update cash_session set closed_at=now(),cash_cents=100,card_cents=0,counted_cash_cents=100,difference_cents=0 where id=${session.id}`,
        ),
      ).rejects.toThrow();
    } finally {
      await pool.end();
    }
  });
});

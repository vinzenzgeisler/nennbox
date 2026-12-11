import { beforeAll, describe, expect, it } from 'vitest';
import { sql } from 'drizzle-orm';
import { createRequestContext, organizationId } from '@nennbox/core';
import { createDatabase, migrate } from './database-service.js';
import { workbasketSeed } from './workbasket-test-fixture.js';
import { createCashDeskRepository } from './cash-desk.js';
import { createInvoicePaymentRepository } from './billing-payments.js';
import { invoices } from './schema/billing.js';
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
  it('uses the ledger, fences concurrent cashiers and freezes an audited close with a discrepancy', async () => {
    const { db, pool, a, ctx, invoice, cash } = await setup();
    try {
      const first = await cash.open(ctx, a.event.id, 'one', 'Kasse 1');
      const second = await cash.open(ctx, a.event.id, 'two', 'Kasse 2');
      expect(
        (await cash.open(ctx, a.event.id, 'one', 'Andere Bezeichnung')).id,
      ).toBe(first.id);
      const outcomes = await Promise.allSettled([
        cash.book(ctx, a.event.id, first.id, 'one', {
          invoiceId: invoice.id,
          method: 'cash',
          expectedOpenCents: 10000,
        }),
        cash.book(ctx, a.event.id, second.id, 'two', {
          invoiceId: invoice.id,
          method: 'card',
          expectedOpenCents: 10000,
        }),
      ]);
      expect(outcomes.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
      expect(outcomes.filter((r) => r.status === 'rejected')).toHaveLength(1);
      const reports = await Promise.all([
        cash.list(ctx, a.event.id, 'one'),
        cash.list(ctx, a.event.id, 'two'),
      ]);
      expect(
        reports
          .flatMap((r) => r!.sessions)
          .reduce((s, r) => s + r.cashCents + r.cardCents, 0),
      ).toBe(10000);
      const closed = await cash.close(ctx, a.event.id, first.id, 'one', 9000);
      expect(closed.differenceCents).toBe(9000 - closed.cashCents);
      expect(await cash.close(ctx, a.event.id, first.id, 'one', 0)).toEqual(
        closed,
      );
      await expect(
        cash.book(ctx, a.event.id, first.id, 'one', {
          invoiceId: invoice.id,
          method: 'cash',
          expectedOpenCents: 10000,
        }),
      ).rejects.toThrow('closed');
      await expect(
        db.execute(
          sql`update cash_session set counted_cash_cents = 1 where id = ${first.id}`,
        ),
      ).rejects.toMatchObject({
        cause: { message: 'cash session is immutable' },
      });
      await expect(
        db.execute(sql`delete from cash_session where id = ${first.id}`),
      ).rejects.toMatchObject({
        cause: { message: 'cash session is immutable' },
      });
      const audit = await db.execute(
        sql`select 1 from event_payment_audit where event_id=${a.event.id} and action='cash_session_closed'`,
      );
      expect(audit.rows).toHaveLength(1);
      await expect(
        cash.close(ctx, a.event.id, second.id, 'one', 0),
      ).rejects.toThrow('not_found');
    } finally {
      await pool.end();
    }
  });
  it('rejects stale amounts after an ordinary payment and rejects disabled, foreign and archived operations', async () => {
    const { db, pool, a, ctx, invoice, cash } = await setup();
    try {
      const session = await cash.open(ctx, a.event.id, 'one', 'Kasse');
      await createInvoicePaymentRepository(db).record(
        ctx,
        invoice.id,
        1000,
        'office',
        'Bank',
        { method: 'transfer' },
      );
      await expect(
        cash.book(ctx, a.event.id, session.id, 'one', {
          invoiceId: invoice.id,
          method: 'cash',
          expectedOpenCents: 10000,
        }),
      ).rejects.toThrow('conflict');
      const b = await workbasketSeed(db)('foreign-cash');
      expect(await cash.list(ctx, b.event.id, 'one')).toBeNull();
      await expect(
        cash.open({ ...ctx, permissions: new Set() }, a.event.id, 'one', 'X'),
      ).rejects.toThrow('forbidden');
      await db.execute(
        sql`update event set registration_form_config = '{"payments":{"onSite":false}}'::jsonb where id = ${a.event.id}`,
      );
      await expect(
        cash.book(ctx, a.event.id, session.id, 'one', {
          invoiceId: invoice.id,
          method: 'card',
          expectedOpenCents: 9000,
        }),
      ).rejects.toThrow('disabled');
      await db.execute(
        sql`update event set status='archived' where id=${a.event.id}`,
      );
      await expect(
        cash.close(ctx, a.event.id, session.id, 'one', 0),
      ).rejects.toThrow('archived');
      await expect(cash.open(ctx, a.event.id, 'two', 'Kasse')).rejects.toThrow(
        'archived',
      );
      expect((await cash.list(ctx, a.event.id, 'one'))!.sessions).toHaveLength(
        1,
      );
    } finally {
      await pool.end();
    }
  });
});

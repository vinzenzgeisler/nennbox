import { describe, expect, it } from 'vitest';
import { sql } from 'drizzle-orm';
import { cashBoundaryFixture } from './cash-desk-test-fixture.js';

const url = process.env.NENNBOX_TEST_DATABASE_URL;
describe.skipIf(!url)('cash station concurrency', () => {
  const h = cashBoundaryFixture();
  const { fixture, book, links } = h;
  it('serializes a same-session double click into one payment and one link', async () => {
    const f = await fixture();
    const results = await Promise.allSettled([book(f), book(f)]);
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    expect(results.filter((r) => r.status === 'rejected')).toMatchObject([
      { reason: { message: 'conflict' } },
    ]);
    const linked = await links(f.session.id);
    expect(linked.rows).toHaveLength(1);
    expect(linked.rows[0]).toMatchObject({ method: 'cash', amount: 10000 });
    const ledger = await h.handle.db.execute(sql`select id from invoice_payment
      where organization_id=${f.a.org.id} and invoice_id=${f.invoice.id}`);
    expect(ledger.rows).toHaveLength(1);
  });

  it.each(['cash', 'card'] as const)(
    'freezes the exact linked %s payments when booking races closing',
    async (method) => {
      const f = await fixture();
      const [booking, closing] = await Promise.allSettled([
        book(f, method),
        f.cash.close(f.ctx, f.a.event.id, f.session.id, 'cashier', 10000),
      ]);
      expect(closing.status).toBe('fulfilled');
      if (closing.status !== 'fulfilled') throw closing.reason;
      const linked = (await links(f.session.id)).rows;
      const ledger = await h.handle.db.execute<{ id: string }>(
        sql`select id from invoice_payment where invoice_id=${f.invoice.id} order by id`,
      );
      expect(ledger.rows.map((p) => p.id)).toEqual(
        linked.map((p) => p.payment_id),
      );
      if (booking.status === 'fulfilled') {
        expect(linked.map((p) => p.payment_id)).toEqual([
          booking.value.paymentId,
        ]);
      } else {
        expect(booking.reason).toMatchObject({ message: 'closed' });
        expect(linked).toEqual([]);
      }
      const cashCents = linked
        .filter((p) => p.method === 'cash')
        .reduce((n, p) => n + p.amount, 0);
      const cardCents = linked
        .filter((p) => p.method === 'card')
        .reduce((n, p) => n + p.amount, 0);
      expect(closing.value).toMatchObject({
        cashCents,
        cardCents,
        countedCashCents: 10000,
        differenceCents: 10000 - cashCents,
      });
      expect(closing.value.closedAt).not.toBeNull();
      expect(
        await f.cash.close(f.ctx, f.a.event.id, f.session.id, 'cashier', 10000),
      ).toEqual(closing.value);
      const audits = await h.handle.db.execute<{
        details: unknown;
      }>(sql`select details
      from event_payment_audit where event_id=${f.a.event.id} and action='cash_session_closed'`);
      expect(audits.rows).toHaveLength(1);
      expect(audits.rows[0]!.details).toMatchObject({ cashCents, cardCents });
    },
  );
});

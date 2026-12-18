import { describe, expect, it } from 'vitest';
import { sql } from 'drizzle-orm';
import { cashBoundaryFixture } from './cash-desk-test-fixture.js';
import { invoicePayments } from '../../schema/billing.js';

const url = process.env.NENNBOX_TEST_DATABASE_URL;
describe.skipIf(!url)('cash station boundaries', () => {
  const h = cashBoundaryFixture();
  const { fixture, book, links } = h;
  it('rejects link UPDATE and DELETE, including after closing', async () => {
    const f = await fixture();
    await book(f);
    for (const close of [false, true]) {
      if (close)
        await f.cash.close(f.ctx, f.a.event.id, f.session.id, 'cashier', 10000);
      for (const statement of [
        sql`update cash_session_payment set session_id=session_id where session_id=${f.session.id}`,
        sql`delete from cash_session_payment where session_id=${f.session.id}`,
      ]) {
        await expect(h.handle.db.execute(statement)).rejects.toMatchObject({
          cause: { message: 'cash booking links are immutable' },
        });
      }
    }
    expect((await links(f.session.id)).rows).toHaveLength(1);
  });

  it('rejects link INSERT after close and for transfer or reversal ledger rows', async () => {
    const f = await fixture();
    const [cash, transfer] = await h.handle.db
      .insert(invoicePayments)
      .values([
        {
          organizationId: f.a.org.id,
          invoiceId: f.invoice.id,
          amountCents: 1000,
          actor: 'cashier',
          reason: 'Cash',
          method: 'cash',
        },
        {
          organizationId: f.a.org.id,
          invoiceId: f.invoice.id,
          amountCents: 1000,
          actor: 'cashier',
          reason: 'Transfer',
          method: 'transfer',
        },
      ])
      .returning();
    const [reversal] = await h.handle.db
      .insert(invoicePayments)
      .values({
        organizationId: f.a.org.id,
        invoiceId: f.invoice.id,
        amountCents: -1000,
        reversesPaymentId: cash!.id,
        actor: 'cashier',
        reason: 'Correction',
        method: 'cash',
      })
      .returning();
    const insert = (paymentId: string) =>
      h.handle.db.execute(sql`insert into cash_session_payment
      (organization_id,event_id,session_id,payment_id)
      values (${f.a.org.id},${f.a.event.id},${f.session.id},${paymentId})`);
    for (const invalid of [transfer!, reversal!]) {
      await expect(insert(invalid.id)).rejects.toMatchObject({
        cause: { message: 'invalid cash booking' },
      });
    }
    await f.cash.close(f.ctx, f.a.event.id, f.session.id, 'cashier', 0);
    // This is a new, otherwise valid positive cash row: rejection is not a PK conflict.
    await expect(insert(cash!.id)).rejects.toMatchObject({
      cause: { message: 'invalid cash booking' },
    });
    expect((await links(f.session.id)).rows).toEqual([]);
  });

  it('allows closing after onSite is disabled but forbids opening or booking', async () => {
    const f = await fixture();
    await book(f);
    await h.handle.db.execute(sql`update event set registration_form_config =
      '{"payments":{"onSite":false}}'::jsonb where id=${f.a.event.id}`);
    await expect(
      f.cash.open(f.ctx, f.a.event.id, 'other', 'New till'),
    ).rejects.toThrow('disabled');
    await expect(book(f, 'card')).rejects.toThrow('disabled');
    const closed = await f.cash.close(
      f.ctx,
      f.a.event.id,
      f.session.id,
      'cashier',
      9500,
    );
    expect(closed).toMatchObject({
      cashCents: 10000,
      countedCashCents: 9500,
      differenceCents: -500,
    });
    expect(closed.closedAt).not.toBeNull();
    await expect(
      f.cash.open(f.ctx, f.a.event.id, 'cashier', 'Reopen'),
    ).rejects.toThrow('disabled');
  });
});

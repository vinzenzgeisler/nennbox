import { randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { sql } from 'drizzle-orm';
import { bankFixture, creditLine } from './bank-reconciliation-fixture.js';

const url = process.env.NENNBOX_TEST_DATABASE_URL;
describe.skipIf(!url)('refunds do not release bank receipts', () => {
  const h = bankFixture();
  async function booked() {
    const f = await h.fixture();
    const invoice = await f.addInvoice(9000);
    await f.importLines([creditLine()]);
    const [line] = await f.lineIds();
    const result = await f.bank.confirm(f.ctx, f.a.event.id, line!, {
      invoiceId: invoice.id,
      actor: 'k',
    });
    if (!result.ok || !result.paymentId) throw new Error('booking failed');
    return { f, invoice, line: line!, paymentId: result.paymentId };
  }
  for (const amountCents of [1000, 9000]) {
    async function refunded() {
      const b = await booked();
      expect(
        await b.f.payments.refundManual!(b.f.ctx, {
          paymentId: b.paymentId,
          amountCents,
          actor: 'k',
          reason: 'ausgezahlt',
          idempotencyKey: randomUUID(),
        }),
      ).not.toBeNull();
      return b;
    }
    it(`${amountCents}: retains booked view and counters after manual refund`, async () => {
      const { f, line } = await refunded();
      const view = await f.bank.list(f.ctx, f.a.event.id, {
        bucket: 'booked',
        limit: 50,
        offset: 0,
      });
      expect(view!.counts).toMatchObject({ booked: 1, reversed: 0 });
      expect(view!.items).toMatchObject([{ id: line, bookingReversed: false }]);
      expect(
        (await f.area.overview(f.ctx, f.a.event.id))!.attention
          .unassignedBankLines,
      ).toBe(0);
    });
    it(`${amountCents}: refuses reopen and a second booking`, async () => {
      const { f, invoice, line } = await refunded();
      expect(await f.bank.reopen(f.ctx, f.a.event.id, line, 'k')).toEqual({
        ok: false,
        reason: 'already_resolved',
      });
      expect(
        await f.bank.confirm(f.ctx, f.a.event.id, line, {
          invoiceId: invoice.id,
          actor: 'k',
        }),
      ).toEqual({ ok: false, reason: 'already_resolved' });
      expect(
        (await f.ledger(invoice.id)).reduce((sum, p) => sum + p.amount, 0),
      ).toBe(9000 - amountCents);
    });
    it(`${amountCents}: keeps the cross-event duplicate protection`, async () => {
      const { f } = await refunded();
      const second = await f.addEvent(9000, 'refund');
      await second.importLines([creditLine()]);
      const [line] = await f.lineIds(second.eventId);
      expect(
        await f.bank.confirm(f.ctx, second.eventId, line!, {
          invoiceId: second.invoiceId,
          actor: 'k',
        }),
      ).toEqual({ ok: false, reason: 'already_booked_elsewhere' });
    });
  }
  it.each([
    'marker-only',
    'positive',
    'partial',
    'wrong-invoice',
    'wrong-method',
  ])('database rejects %s as a correction', async (kind) => {
    const { f, invoice, line, paymentId } = await booked();
    const target =
      kind === 'wrong-invoice' ? await f.addInvoice(9000) : invoice;
    const id = randomUUID();
    await h.handle.db
      .execute(sql`insert into invoice_payment (id, organization_id, invoice_id, amount_cents, method, actor, reason, reverses_payment_id)
        values (${id}, ${f.a.org.id}, ${target.id}, ${kind === 'positive' ? 1 : kind === 'partial' ? -1000 : -9000}, ${kind === 'wrong-method' ? 'cash' : 'transfer'}, 'k', 'marker', ${paymentId})`);
    if (kind !== 'marker-only')
      await h.handle.db
        .execute(sql`insert into invoice_payment_audit_event (organization_id, payment_id, action, actor, reason)
        values (${f.a.org.id}, ${id}, 'reversal', 'k', 'marker')`);
    await expect(
      h.handle.db.execute(
        sql`update bank_statement_line set status = 'open', payment_id = null, resolved_by = null, resolved_at = null where id = ${line}`,
      ),
    ).rejects.toThrow();
  });
});

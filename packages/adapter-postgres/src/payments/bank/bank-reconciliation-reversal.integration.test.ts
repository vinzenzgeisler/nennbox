import { describe, expect, it } from 'vitest';
import { sql } from 'drizzle-orm';
import { bankFixture, creditLine } from './bank-reconciliation-fixture.js';

const url = process.env.NENNBOX_TEST_DATABASE_URL;
const page = { limit: 50, offset: 0 } as const;

/** A bank line booked on an invoice and then reversed in the payments area (#314 review P2-1). */
describe.skipIf(!url)('bank statement line after a reversal', () => {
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
    if (!result.ok) throw new Error(result.reason);
    return { f, invoice, line: line!, paymentId: result.paymentId! };
  }
  const list = (
    f: Awaited<ReturnType<typeof h.fixture>>,
    bucket: 'certain' | 'booked' | 'reversed',
  ) => f.bank.list(f.ctx, f.a.event.id, { bucket, ...page });

  it('shows the reversed booking as unassigned, counts it and lets the line be booked again', async () => {
    const { f, invoice, line, paymentId } = await booked();
    expect((await list(f, 'booked'))!.counts).toMatchObject({
      booked: 1,
      reversed: 0,
    });
    expect(
      (await f.area.overview(f.ctx, f.a.event.id))!.attention
        .unassignedBankLines,
    ).toBe(0);
    // A wrong confirmation is undone through the ledger, as the treasurer would.
    expect(
      await f.payments.correct(f.ctx, paymentId, 'k', 'falsch zugeordnet'),
    ).not.toBeNull();
    const reversed = await list(f, 'reversed');
    expect(reversed!.counts).toMatchObject({ booked: 0, reversed: 1 });
    expect(reversed!.openCents).toBe(9000);
    expect(reversed!.items).toMatchObject([
      { id: line, status: 'booked', bookingReversed: true },
    ]);
    expect((await list(f, 'booked'))!.items).toEqual([]);
    expect(
      (await f.area.overview(f.ctx, f.a.event.id))!.attention
        .unassignedBankLines,
    ).toBe(1);
    // The line is open again, proposals work, and it books on the invoice (or another one).
    expect(await f.bank.reopen(f.ctx, f.a.event.id, line, 'k')).toEqual({
      ok: true,
    });
    const open = (await Promise.all(
      (['certain', 'check', 'none'] as const).map((bucket) =>
        f.bank.list(f.ctx, f.a.event.id, { bucket, ...page }),
      ),
    ))!.flatMap((result) => result!.items);
    expect(open).toMatchObject([
      { id: line, status: 'open', bookingReversed: false, paymentId: null },
    ]);
    expect(
      (await f.area.overview(f.ctx, f.a.event.id))!.attention
        .unassignedBankLines,
    ).toBe(1);
    const again = await f.bank.confirm(f.ctx, f.a.event.id, line, {
      invoiceId: invoice.id,
      actor: 'k',
    });
    expect(again).toMatchObject({ ok: true });
    expect(
      (await f.ledger(invoice.id)).map((r) => r.amount).sort((a, b) => a - b),
    ).toEqual([-9000, 9000, 9000]);
    expect(
      (await f.area.overview(f.ctx, f.a.event.id))!.attention
        .unassignedBankLines,
    ).toBe(0);
    const audit = await h.handle.db.execute<{
      details: { paymentId?: string };
    }>(
      sql`select details from event_payment_audit where organization_id = ${f.a.org.id} and action = 'bank_line_reopened'`,
    );
    expect(audit.rows.map((r) => r.details.paymentId)).toEqual([paymentId]);
  });

  it('keeps a line final while its payment stands, in the service and in the database', async () => {
    const { f, line, paymentId } = await booked();
    expect(await f.bank.reopen(f.ctx, f.a.event.id, line, 'k')).toEqual({
      ok: false,
      reason: 'already_resolved',
    });
    await expect(
      h.handle.db.execute(
        sql`update bank_statement_line set status = 'open', payment_id = null, resolved_by = null, resolved_at = null where id = ${line}`,
      ),
    ).rejects.toThrow();
    await f.payments.correct(f.ctx, paymentId, 'k', 'falsch');
    // Once reversed, the database allows exactly the reopening.
    await h.handle.db.execute(
      sql`update bank_statement_line set status = 'open', payment_id = null, resolved_by = null, resolved_at = null where id = ${line}`,
    );
    expect((await list(f, 'reversed'))!.counts.reversed).toBe(0);
  });

  it('can be booked on another invoice, leaving the ledger net correct', async () => {
    const { f, invoice, line, paymentId } = await booked();
    const other = await f.addInvoice(9000, {
      firstName: 'Erika',
      lastName: 'Muster',
    });
    await f.payments.correct(f.ctx, paymentId, 'k', 'falsch zugeordnet');
    await f.bank.reopen(f.ctx, f.a.event.id, line, 'k');
    expect(
      await f.bank.confirm(f.ctx, f.a.event.id, line, {
        invoiceId: other.id,
        actor: 'k',
      }),
    ).toMatchObject({ ok: true });
    const net = async (id: string) =>
      (await f.ledger(id)).reduce((sum, r) => sum + r.amount, 0);
    expect([await net(invoice.id), await net(other.id)]).toEqual([0, 9000]);
  });

  it('does not block the same bank line in a second event after the reversal', async () => {
    const { f, line, paymentId } = await booked();
    const second = await f.addEvent(9000, 'zwei');
    await second.importLines([creditLine()]);
    const [line2] = await f.lineIds(second.eventId);
    expect(
      await f.bank.confirm(f.ctx, second.eventId, line2!, {
        invoiceId: second.invoiceId,
        actor: 'k',
      }),
    ).toEqual({ ok: false, reason: 'already_booked_elsewhere' });
    await f.payments.correct(f.ctx, paymentId, 'k', 'falsch');
    expect(
      await f.bank.confirm(f.ctx, second.eventId, line2!, {
        invoiceId: second.invoiceId,
        actor: 'k',
      }),
    ).toMatchObject({ ok: true });
    // The first event's line is still booked-but-reversed; booking it again is now blocked.
    expect(await f.bank.reopen(f.ctx, f.a.event.id, line, 'k')).toEqual({
      ok: true,
    });
    const invoiceId = (
      await f.addInvoice(9000, { firstName: 'A', lastName: 'B' })
    ).id;
    expect(
      await f.bank.confirm(f.ctx, f.a.event.id, line, {
        invoiceId,
        actor: 'k',
      }),
    ).toEqual({ ok: false, reason: 'already_booked_elsewhere' });
  });
});

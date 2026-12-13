import { describe, expect, it } from 'vitest';
import { sql } from 'drizzle-orm';
import { bankFixture, creditLine } from './bank-reconciliation-fixture.js';

const url = process.env.NENNBOX_TEST_DATABASE_URL;
const all = { bucket: 'certain', limit: 100, offset: 0 } as const;
describe.skipIf(!url)('bank statement line lifecycle', () => {
  const h = bankFixture();

  it('ignores, reopens and keeps booked lines final', async () => {
    const f = await h.fixture();
    const invoice = await f.addInvoice(9000);
    await f.importLines([creditLine(), creditLine({ amountCents: 123 })]);
    const [small, big] = await f.lineIds();
    expect(
      await f.bank.ignore(f.ctx, f.a.event.id, small!, {
        reason: 'Spende',
        actor: 'k',
      }),
    ).toEqual({ ok: true });
    expect(
      await f.bank.ignore(f.ctx, f.a.event.id, small!, {
        reason: 'nochmal',
        actor: 'k',
      }),
    ).toEqual({ ok: false, reason: 'already_resolved' });
    expect(
      await f.bank.confirm(f.ctx, f.a.event.id, small!, {
        invoiceId: invoice.id,
        actor: 'k',
      }),
    ).toEqual({ ok: false, reason: 'already_resolved' });
    const ignored = await f.bank.list(f.ctx, f.a.event.id, {
      ...all,
      bucket: 'ignored',
    });
    expect(ignored!.items[0]).toMatchObject({
      ignoreReason: 'Spende',
      status: 'ignored',
    });
    expect(await f.bank.reopen(f.ctx, f.a.event.id, small!, 'k')).toEqual({
      ok: true,
    });
    expect(
      (await f.bank.list(f.ctx, f.a.event.id, { ...all, bucket: 'none' }))!
        .total,
    ).toBe(2);
    await f.bank.confirm(f.ctx, f.a.event.id, big!, {
      invoiceId: invoice.id,
      actor: 'k',
    });
    expect(await f.bank.reopen(f.ctx, f.a.event.id, big!, 'k')).toEqual({
      ok: false,
      reason: 'already_resolved',
    });
    expect(
      await f.bank.ignore(f.ctx, f.a.event.id, big!, {
        reason: 'x',
        actor: 'k',
      }),
    ).toEqual({ ok: false, reason: 'already_resolved' });
  });

  it('keeps accounting open on an archived event', async () => {
    const f = await h.fixture();
    const invoice = await f.addInvoice(9000);
    await f.importLines([creditLine()]);
    await h.handle.db.execute(
      sql`update event set status = 'archived' where id = ${f.a.event.id}`,
    );
    expect(
      await f.importLines([creditLine({ amountCents: 55 })]),
    ).toMatchObject({ added: 1 });
    const [line] = await f.lineIds();
    expect(
      await f.bank.confirm(f.ctx, f.a.event.id, line!, {
        invoiceId: invoice.id,
        actor: 'k',
      }),
    ).toMatchObject({ ok: true });
  });
});

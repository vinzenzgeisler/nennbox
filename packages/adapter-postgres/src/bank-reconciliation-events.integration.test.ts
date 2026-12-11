import { describe, expect, it } from 'vitest';
import { bankFixture, creditLine } from './bank-reconciliation-fixture.js';

const url = process.env.NENNBOX_TEST_DATABASE_URL;

describe.skipIf(!url)('bank statement lines across events', () => {
  const h = bankFixture();

  it('refuses the same bank line twice when it was imported into two events', async () => {
    const f = await h.fixture();
    const invoice = await f.addInvoice(9000);
    const second = await f.addEvent(9000, 'zwei');
    // The same statement is imported into both events through the real hash function.
    await f.importLines([creditLine()]);
    expect(await second.importLines([creditLine()])).toMatchObject({
      added: 1,
    });
    const [l1] = await f.lineIds(f.a.event.id);
    const [l2] = await f.lineIds(second.eventId);
    const results = await Promise.all([
      f.bank.confirm(f.ctx, f.a.event.id, l1!, {
        invoiceId: invoice.id,
        actor: 'a',
      }),
      f.bank.confirm(f.ctx, second.eventId, l2!, {
        invoiceId: second.invoiceId,
        actor: 'b',
      }),
    ]);
    expect(results.filter((r) => r.ok)).toHaveLength(1);
    expect(results.find((r) => !r.ok)).toEqual({
      ok: false,
      reason: 'already_booked_elsewhere',
    });
  });

  it('recognizes a later file with another order and more payers: only the new payer is added (#314 review)', async () => {
    const f = await h.fixture();
    const second = await f.addEvent(9000, 'zwei');
    const p1 = creditLine({
      payerName: 'Anna Beispiel',
      payerIban: 'DE02120300000000202051',
    });
    const p2 = creditLine({
      payerName: 'Bernd Muster',
      payerIban: 'DE89370400440532013000',
    });
    // Same day, same amount, generic purpose; the second file lists the day newest first.
    expect(await f.importLines([p1])).toMatchObject({
      added: 1,
      duplicates: 0,
    });
    expect(await f.importLines([p2, p1])).toMatchObject({
      added: 1,
      duplicates: 1,
    });
    const payers = await f.bank.list(f.ctx, f.a.event.id, {
      bucket: 'none',
      limit: 50,
      offset: 0,
    });
    expect(payers!.items.map((i) => i.payerName).sort()).toEqual([
      'Anna Beispiel',
      'Bernd Muster',
    ]);
    // The same two files in the other event: the later file does not swap the payers either.
    expect(await second.importLines([p2, p1])).toMatchObject({ added: 2 });
    expect(await second.importLines([p1])).toMatchObject({
      added: 0,
      duplicates: 1,
    });
  });
});

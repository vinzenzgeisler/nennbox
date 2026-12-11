import { describe, expect, it } from 'vitest';
import { sql } from 'drizzle-orm';
import { bankFixture, creditLine } from './bank-reconciliation-fixture.js';

const url = process.env.NENNBOX_TEST_DATABASE_URL;
const ROUNDS = 8;

/** The row lock and the re-read of the status serialize every action on one line (#314 review P2-5). */
describe.skipIf(!url)('parallel actions on one bank line', () => {
  const h = bankFixture();
  const status = async (id: string) =>
    (
      await h.handle.db.execute<{ status: string; payment_id: string | null }>(
        sql`select status, payment_id from bank_statement_line where id = ${id}`,
      )
    ).rows[0]!;

  const lineOf = async (org: string, remittance: string) =>
    (
      await h.handle.db.execute<{ id: string }>(
        sql`select id from bank_statement_line where organization_id = ${org} and remittance = ${remittance}`,
      )
    ).rows[0]!.id;

  it('lets exactly one of ignore and confirm win, and leaves ledger and line consistent', async () => {
    const f = await h.fixture();
    for (let round = 0; round < ROUNDS; round++) {
      const invoice = await f.addInvoice(9000);
      await f.importLines([creditLine({ remittance: `Nenngeld ${round}` })]);
      const line = await lineOf(f.a.org.id, `Nenngeld ${round}`);
      const [ignored, confirmed] = await Promise.all([
        f.bank.ignore(f.ctx, f.a.event.id, line, { reason: 'x', actor: 'a' }),
        f.bank.confirm(f.ctx, f.a.event.id, line, {
          invoiceId: invoice.id,
          actor: 'b',
        }),
      ]);
      expect([ignored.ok, confirmed.ok].filter(Boolean)).toHaveLength(1);
      const row = await status(line);
      expect(row.status).toBe(confirmed.ok ? 'booked' : 'ignored');
      expect(await f.ledger(invoice.id)).toHaveLength(confirmed.ok ? 1 : 0);
      if (!confirmed.ok)
        expect(confirmed).toEqual({ ok: false, reason: 'already_resolved' });
    }
  });

  it('keeps reopen and confirm of an ignored line consistent: booked with one payment, or open with none', async () => {
    const f = await h.fixture();
    for (let round = 0; round < ROUNDS; round++) {
      const invoice = await f.addInvoice(9000);
      await f.importLines([creditLine({ remittance: `Nenngeld ${round}` })]);
      const line = await lineOf(f.a.org.id, `Nenngeld ${round}`);
      await f.bank.ignore(f.ctx, f.a.event.id, line, {
        reason: 'x',
        actor: 'a',
      });
      const [reopened, confirmed] = await Promise.all([
        f.bank.reopen(f.ctx, f.a.event.id, line, 'a'),
        f.bank.confirm(f.ctx, f.a.event.id, line, {
          invoiceId: invoice.id,
          actor: 'b',
        }),
      ]);
      expect(reopened).toEqual({ ok: true });
      const row = await status(line);
      if (confirmed.ok) {
        // Reopen ran first, the confirmation then booked the open line.
        expect(row.status).toBe('booked');
        expect(await f.ledger(invoice.id)).toHaveLength(1);
      } else {
        // The confirmation met the still ignored line and booked nothing.
        expect(confirmed).toEqual({ ok: false, reason: 'already_resolved' });
        expect(row).toEqual({ status: 'open', payment_id: null });
        expect(await f.ledger(invoice.id)).toHaveLength(0);
      }
    }
  });
});

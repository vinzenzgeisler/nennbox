import { describe, expect, it } from 'vitest';
import { bankFixture, creditLine } from './bank-reconciliation-fixture.js';
import {
  needsConfirmation,
  previewMethodChange,
} from '../../payment-method-guard.js';

const url = process.env.NENNBOX_TEST_DATABASE_URL;

/** Switching bank transfer off must show the statement lines that are still to be assigned (#314 review P2-4). */
describe.skipIf(!url)(
  'removing bank transfer with open statement lines',
  () => {
    const h = bankFixture();
    const off = (eventId: string) => ({
      kind: 'event' as const,
      eventId,
      config: { payments: { bankTransfer: false } },
    });

    it('counts open lines and booked-then-reversed lines, and asks for confirmation without invoices', async () => {
      const f = await h.fixture();
      const db = h.handle.db;
      const invoice = await f.addInvoice(9000);
      await f.importLines([creditLine(), creditLine({ amountCents: 500 })]);
      const [a, b] = await f.lineIds();
      const preview = await previewMethodChange(
        db,
        f.a.org.id,
        off(f.a.event.id),
      );
      expect(preview.removed).toContain('transfer');
      expect(preview.impact.openBankLines).toBe(2);
      expect(needsConfirmation(preview)).toBe(true);
      // A line booked on the invoice stands: it is not "to assign", so only the other counts.
      const booked = await f.bank.confirm(f.ctx, f.a.event.id, b!, {
        invoiceId: invoice.id,
        actor: 'k',
      });
      expect(booked).toMatchObject({ ok: true });
      // The 500-cent line is smaller than the invoice: it books partially.
      expect(
        (await previewMethodChange(db, f.a.org.id, off(f.a.event.id))).impact
          .openBankLines,
      ).toBe(1);
      // Reversing the booking makes the money unassigned again.
      if (booked.ok)
        await f.payments.correct(f.ctx, booked.paymentId!, 'k', 'falsch');
      expect(
        (await previewMethodChange(db, f.a.org.id, off(f.a.event.id))).impact
          .openBankLines,
      ).toBe(2);
      await f.bank.ignore(f.ctx, f.a.event.id, a!, { reason: 'x', actor: 'k' });
      expect(
        (await previewMethodChange(db, f.a.org.id, off(f.a.event.id))).impact
          .openBankLines,
      ).toBe(1);
    });

    it('ignores other tenants, unrelated changes and nothing to assign', async () => {
      const f = await h.fixture();
      const db = h.handle.db;
      await f.importLines([creditLine()]);
      const foreign = await previewMethodChange(db, crypto.randomUUID(), {
        kind: 'organization',
        config: { payments: { bankTransfer: false } },
      });
      expect(foreign.impact.openBankLines).toBe(0);
      expect(needsConfirmation(foreign)).toBe(false);
      const unrelated = await previewMethodChange(db, f.a.org.id, {
        kind: 'event',
        eventId: f.a.event.id,
        config: { payments: { onSite: false } },
      });
      expect(unrelated.impact.openBankLines).toBe(0);
      const [line] = await f.lineIds();
      await f.bank.ignore(f.ctx, f.a.event.id, line!, {
        reason: 'x',
        actor: 'k',
      });
      const settled = await previewMethodChange(
        db,
        f.a.org.id,
        off(f.a.event.id),
      );
      expect(settled.impact.openBankLines).toBe(0);
      expect(needsConfirmation(settled)).toBe(false);
    });
  },
);

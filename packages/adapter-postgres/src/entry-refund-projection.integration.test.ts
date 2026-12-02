import { beforeAll, describe, expect, it } from 'vitest';
import { createDatabase, migrate } from './database-service.js';
import { workbasketSeed } from './workbasket-test-fixture.js';
import { projectEntryRows } from './entry-projection.js';
import { createInvoicePaymentRepository } from './billing-payments.js';
import { invoices } from './schema/billing.js';
import { entries } from './schema/entries.js';
import { eq } from 'drizzle-orm';

const url = process.env.NENNBOX_TEST_DATABASE_URL;
describe.skipIf(!url)('cancelled bank payment projection', () => {
  beforeAll(async () => {
    await migrate(url!);
  });
  it('shows the remaining refund after cancellation, partial return and full return', async () => {
    const { db, pool } = await createDatabase(url!);
    const seed = workbasketSeed(db);
    try {
      const a = await seed('bank-projection');
      const ctx = { ...a.ctx, permissions: new Set(['payment:write']) };
      const [invoice] = await db
        .insert(invoices)
        .values({
          organizationId: a.org.id,
          eventId: a.event.id,
          registrationGroupId: a.group.id,
          totalCents: 4200,
          currency: 'EUR',
          paymentReference: crypto.randomUUID(),
        })
        .returning();
      const repo = createInvoicePaymentRepository(db);
      const receipt = (await repo.record(
        ctx,
        invoice!.id,
        4200,
        'cashier',
        'Eingang',
      )) as { id: string };
      const payment = async () => {
        const rows = await db
          .select()
          .from(entries)
          .where(eq(entries.id, a.entry.id));
        const projected = await projectEntryRows(db, ctx, rows);
        return projected[0]!.statusProjection!.dimensions.find(
          (d) => d.key === 'payment',
        )!;
      };
      expect((await payment()).label.de).toBe('Bezahlt');
      await pool.query(
        "UPDATE entry SET acceptance_status='withdrawn' WHERE id=$1",
        [a.entry.id],
      );
      expect(await payment()).toMatchObject({
        label: { de: 'Rückzahlung offen' },
        meaning: 'missing',
        nextAction: null,
      });
      const refund = (amountCents: number) =>
        repo.refundManual!(ctx, {
          paymentId: receipt.id,
          amountCents,
          actor: 'cashier',
          reason: 'Rücküberweisung',
          refundedOn: '2026-12-01',
          idempotencyKey: crypto.randomUUID(),
        });
      await refund(1250);
      expect((await payment()).label.de).toBe('Rückzahlung offen');
      await refund(2950);
      expect((await payment()).meaning).toBe('not_relevant');
    } finally {
      await seed.cleanup();
      await pool.end();
    }
  });
});

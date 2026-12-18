import { beforeAll, describe, expect, it } from 'vitest';
import { createDatabase, migrate } from './database-service.js';
import { workbasketSeed } from './workbasket-test-fixture.js';
import { projectEntryRows } from './entry-projection.js';
import { createInvoicePaymentRepository } from './payments/billing-payments.js';
import { invoices, invoicePayments } from './schema/billing.js';
import { organizations } from './schema/organization.js';
import { paymentRefundIntents } from './schema/provider-payments.js';
import { settleCancellationRefund, type PaymentProvider } from '@nennbox/core';
import { createPaymentRefundRepository } from './payments/payment-refunds.js';
import {
  createRefundIntentRepository,
  openRefundIntent,
} from './payments/payment-refund-intents.js';
import { entries } from './schema/entries.js';
import { eq } from 'drizzle-orm';

const url = process.env.NENNBOX_TEST_DATABASE_URL;
describe.skipIf(!url)('cancelled payment projection', () => {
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

  it.each(
    [0, 50, 100].flatMap((percent) =>
      [0, 1000].map((bankCents) => ({ percent, bankCents })),
    ),
  )(
    'settles a $percent% Stripe rule independently of $bankCents bank cents',
    async ({ percent, bankCents }) => {
      const { db, pool } = await createDatabase(url!);
      const seed = workbasketSeed(db);
      try {
        const a = await seed('stripe-projection');
        const ctx = { ...a.ctx, permissions: new Set(['payment:write']) };
        await db
          .update(organizations)
          .set({
            registrationFormConfig: {
              payments: {
                refundPolicy: {
                  enabled: true,
                  tiers: [],
                  rejectedPercent: percent,
                },
              },
            },
          })
          .where(eq(organizations.id, a.org.id));
        const [invoice] = await db
          .insert(invoices)
          .values({
            organizationId: a.org.id,
            eventId: a.event.id,
            registrationGroupId: a.group.id,
            totalCents: 4200 + bankCents,
            currency: 'EUR',
            paymentReference: crypto.randomUUID(),
          })
          .returning();
        const bank = createInvoicePaymentRepository(db);
        const receipt =
          bankCents > 0
            ? ((await bank.record(
                ctx,
                invoice!.id,
                bankCents,
                'cashier',
                'Bank',
              )) as { id: string })
            : null;
        const providerPaymentId = 'pi_' + crypto.randomUUID();
        await db.insert(invoicePayments).values({
          organizationId: a.org.id,
          invoiceId: invoice!.id,
          amountCents: 4200,
          method: 'online',
          providerPaymentId,
          actor: 'stripe',
          reason: 'Payment received',
        });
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
        await db.transaction(async (tx) => {
          await tx
            .update(entries)
            .set({ acceptanceStatus: 'rejected' })
            .where(eq(entries.id, a.entry.id));
          await openRefundIntent(tx, a.org.id, a.entry.id, 'rejected');
        });
        expect((await payment()).value).toBe('refund_pending');
        await db
          .update(paymentRefundIntents)
          .set({
            status: 'failed',
            percent,
            failure: 'provider_unavailable',
          })
          .where(eq(paymentRefundIntents.invoiceId, invoice!.id));
        expect((await payment()).value).toBe('refund_pending');
        await db
          .update(paymentRefundIntents)
          .set({
            status: 'pending',
            percent: null,
            failure: null,
          })
          .where(eq(paymentRefundIntents.invoiceId, invoice!.id));
        const refunds = createPaymentRefundRepository(db);
        // Only refund is used by settlement; no external provider is contacted.
        const provider = {
          refund: async () => ({ id: 're_' + crypto.randomUUID() }),
        } as unknown as PaymentProvider;
        expect(
          await settleCancellationRefund(ctx, invoice!.id, {
            intents: createRefundIntentRepository(db),
            refunds,
            provider,
          }),
        ).toMatchObject({
          status: percent === 0 ? 'skipped' : 'done',
          percent,
          refundedCents: (4200 * percent) / 100,
          failure: null,
        });
        // The unrefunded Stripe share belongs to the organizer, not the bank balance.
        expect((await payment()).value).toBe(
          bankCents > 0 ? 'refund_pending' : 'not_relevant',
        );
        if (receipt) {
          const refundBank = (amountCents: number) =>
            bank.refundManual!(ctx, {
              paymentId: receipt.id,
              amountCents,
              actor: 'cashier',
              reason: 'Bank return',
              idempotencyKey: crypto.randomUUID(),
            });
          await refundBank(400);
          expect((await payment()).value).toBe('refund_pending');
          await refundBank(600);
          expect((await payment()).value).toBe('not_relevant');
        }
        // A later explicit office refund must remain visible even after policy completion.
        if (percent < 100) {
          const key = crypto.randomUUID();
          expect(
            await refunds.reserve(ctx, {
              invoiceId: invoice!.id,
              providerPaymentId,
              idempotencyKey: key,
              source: {
                kind: 'manual',
                amountCents: 100,
                actor: 'cashier',
                reason: 'Extra refund',
              },
            }),
          ).toMatchObject({ status: 'reserved' });
          expect((await payment()).value).toBe('refund_pending');
          await refunds.rejectReservation!(ctx, key);
          expect((await payment()).value).toBe('not_relevant');
        }
        // Late receipts reopen the office decision instead of reusing the completed rule.
        await db
          .update(paymentRefundIntents)
          .set({
            trigger: 'late_payment',
            status: 'failed',
            failure: 'payment_after_cancellation',
          })
          .where(eq(paymentRefundIntents.invoiceId, invoice!.id));
        await db.insert(invoicePayments).values({
          organizationId: a.org.id,
          invoiceId: invoice!.id,
          amountCents: 500,
          method: 'online',
          providerPaymentId: 'pi_late_' + crypto.randomUUID(),
          actor: 'stripe',
          reason: 'Late payment',
        });
        expect((await payment()).value).toBe('refund_pending');
      } finally {
        await seed.cleanup();
        await pool.end();
      }
    },
  );
});

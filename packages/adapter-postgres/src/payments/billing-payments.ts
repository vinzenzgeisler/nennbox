import { queueInvoiceNotification } from '../participants/notifications/participant-notification-mail.js';
import { recordManualRefund } from './billing-manual-refunds.js';
import type { Database, TransactionDatabase } from '../database.js';

import type {
  InvoicePaymentRepository,
  ManualPaymentOptions,
  PaymentRecipientRepository,
  PaymentRecipient,
  RequestContext,
} from '@nennbox/core';

import {
  organizationPaymentRecipients,
  invoices,
  invoicePayments,
  invoicePaymentAuditEvents,
} from '../schema/billing.js';

import { eq, and } from 'drizzle-orm';

import { sql } from 'drizzle-orm';

import { deriveInvoiceStatus } from '@nennbox/core';

export function createInvoicePaymentRepository(
  db: Database,
): InvoicePaymentRepository {
  return {
    refundManual: (ctx, input) => recordManualRefund(db, ctx, input),
    record: async (ctx, invoiceId, amountCents, actor, reason, options) =>
      db.transaction((tx) =>
        recordPaymentInTransaction(
          tx,
          ctx,
          invoiceId,
          amountCents,
          actor,
          reason,
          options,
        ),
      ),
    correct: async (ctx, paymentId, actor, reason) =>
      db.transaction(async (tx) => {
        const [original] = await tx
          .select()
          .from(invoicePayments)
          .where(
            and(
              eq(invoicePayments.organizationId, ctx.organizationId),
              eq(invoicePayments.id, paymentId),
            ),
          );
        if (
          !original ||
          original.reversesPaymentId !== null ||
          original.method === 'online' ||
          original.providerPaymentId !== null ||
          original.amountCents <= 0
        )
          return null;
        await tx
          .select({ id: invoices.id })
          .from(invoices)
          .where(
            and(
              eq(invoices.organizationId, ctx.organizationId),
              eq(invoices.id, original.invoiceId),
            ),
          )
          .for('update');
        const [alreadyReversed] = await tx
          .select({ id: invoicePayments.id })
          .from(invoicePayments)
          .where(
            and(
              eq(invoicePayments.organizationId, ctx.organizationId),
              eq(invoicePayments.reversesPaymentId, paymentId),
            ),
          )
          .limit(1);
        if (alreadyReversed) return null;
        const [reversal] = await tx
          .insert(invoicePayments)
          .values({
            organizationId: ctx.organizationId,
            invoiceId: original.invoiceId,
            amountCents: -original.amountCents,
            reversesPaymentId: original.id,
            method: original.method,
            actor,
            reason,
          })
          .returning();
        await tx.insert(invoicePaymentAuditEvents).values({
          organizationId: ctx.organizationId,
          paymentId: reversal!.id,
          action: 'reversal',
          actor,
          reason,
        });
        const [invoice] = await tx
          .select()
          .from(invoices)
          .where(
            and(
              eq(invoices.organizationId, ctx.organizationId),
              eq(invoices.id, original.invoiceId),
            ),
          );
        const sums = await tx
          .select({
            total: sql<number>`coalesce(sum(${invoicePayments.amountCents}),0)`,
          })
          .from(invoicePayments)
          .where(
            and(
              eq(invoicePayments.organizationId, ctx.organizationId),
              eq(invoicePayments.invoiceId, original.invoiceId),
            ),
          );
        if (invoice)
          await tx
            .update(invoices)
            .set({
              status: deriveInvoiceStatus(
                invoice.totalCents,
                Number(sums[0]?.total ?? 0),
                invoice.status === 'cancelled',
              ),
            })
            .where(
              and(
                eq(invoices.organizationId, ctx.organizationId),
                eq(invoices.id, original.invoiceId),
              ),
            );
        return reversal;
      }),
  };
}

export function createPaymentRecipientRepository(
  db: Database,
): PaymentRecipientRepository {
  return {
    delete: async (ctx) => {
      await db
        .delete(organizationPaymentRecipients)
        .where(
          eq(organizationPaymentRecipients.organizationId, ctx.organizationId),
        );
    },
    get: async (ctx) => {
      const [row] = await db
        .select()
        .from(organizationPaymentRecipients)
        .where(
          eq(organizationPaymentRecipients.organizationId, ctx.organizationId),
        );
      return row
        ? {
            accountName: row.accountName,
            address: row.address,
            iban: row.iban,
            bic: row.bic,
          }
        : null;
    },
    set: async (ctx, recipient: PaymentRecipient) => {
      const [row] = await db
        .insert(organizationPaymentRecipients)
        .values({
          organizationId: ctx.organizationId,
          accountName: recipient.accountName,
          address: recipient.address ?? null,
          iban: recipient.iban,
          bic: recipient.bic ?? null,
        })
        .onConflictDoUpdate({
          target: organizationPaymentRecipients.organizationId,
          set: {
            accountName: recipient.accountName,
            address: recipient.address ?? null,
            iban: recipient.iban,
            bic: recipient.bic ?? null,
            updatedAt: new Date(),
          },
        })
        .returning();
      return {
        accountName: row!.accountName,
        address: row!.address,
        iban: row!.iban,
        bic: row!.bic,
      };
    },
  };
}

/** Shared ledger booking used by the cash station inside its locking transaction. */
export async function recordPaymentInTransaction(
  tx: TransactionDatabase,
  ctx: RequestContext,
  invoiceId: string,
  amountCents: number,
  actor: string,
  reason: string,
  options?: ManualPaymentOptions,
) {
  const [invoice] = await tx
    .select()
    .from(invoices)
    .where(
      and(
        eq(invoices.organizationId, ctx.organizationId),
        eq(invoices.id, invoiceId),
      ),
    )
    .for('update');
  if (!invoice || invoice.status === 'cancelled' || invoice.totalCents === 0)
    return null;
  const [payment] = await tx
    .insert(invoicePayments)
    .values({
      organizationId: ctx.organizationId,
      invoiceId,
      amountCents,
      actor,
      reason,
      ...(options?.method ? { method: options.method } : {}),
      ...(options?.receivedOn
        ? { occurredAt: new Date(`${options.receivedOn}T12:00:00Z`) }
        : {}),
    })
    .returning();
  await tx.insert(invoicePaymentAuditEvents).values({
    organizationId: ctx.organizationId,
    paymentId: payment!.id,
    action: 'recorded',
    actor,
    reason,
  });
  const sums = await tx
    .select({
      total: sql<number>`coalesce(sum(${invoicePayments.amountCents}),0)`,
    })
    .from(invoicePayments)
    .where(
      and(
        eq(invoicePayments.organizationId, ctx.organizationId),
        eq(invoicePayments.invoiceId, invoiceId),
      ),
    );
  const status = deriveInvoiceStatus(
    invoice.totalCents,
    Number(sums[0]?.total ?? 0),
  );
  await tx
    .update(invoices)
    .set({ status })
    .where(
      and(
        eq(invoices.organizationId, ctx.organizationId),
        eq(invoices.id, invoiceId),
      ),
    );
  await queueInvoiceNotification(tx, ctx.organizationId, invoiceId, {
    templateKey: 'payment-received',
    idempotencyKey: `payment-received:${payment!.id}`,
    amountCents,
  });
  return payment;
}

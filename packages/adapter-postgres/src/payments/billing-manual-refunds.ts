import { queueInvoiceNotification } from '../participants/notifications/participant-notification-mail.js';
import { and, eq, sql } from 'drizzle-orm';
import { deriveInvoiceStatus, type RequestContext } from '@nennbox/core';
import type { Database } from '../database.js';
import {
  invoices,
  invoicePayments,
  invoicePaymentAuditEvents,
} from '../schema/billing.js';

/** A linked negative receipt records an already executed bank refund, not a provider operation. */
export async function recordManualRefund(
  db: Database,
  ctx: RequestContext,
  input: {
    paymentId: string;
    amountCents: number;
    actor: string;
    reason: string;
    idempotencyKey: string;
    refundedOn?: string | undefined;
  },
) {
  if (!ctx.permissions.has('payment:write')) throw new Error('Forbidden');
  if (
    !Number.isSafeInteger(input.amountCents) ||
    input.amountCents <= 0 ||
    input.amountCents > 2147483647 ||
    (input.refundedOn !== undefined &&
      (!/^\d{4}-\d{2}-\d{2}$/.test(input.refundedOn) ||
        !Number.isFinite(Date.parse(input.refundedOn)) ||
        new Date(input.refundedOn).toISOString().slice(0, 10) !==
          input.refundedOn)) ||
    !input.actor.trim() ||
    !input.reason.trim()
  )
    throw new Error('Invalid refund');
  return db.transaction(async (tx) => {
    const [receipt] = await tx
      .select()
      .from(invoicePayments)
      .where(
        and(
          eq(invoicePayments.organizationId, ctx.organizationId),
          eq(invoicePayments.id, input.paymentId),
        ),
      );
    if (
      !receipt ||
      receipt.method === 'online' ||
      receipt.providerPaymentId ||
      receipt.amountCents <= 0 ||
      receipt.reversesPaymentId
    )
      return null;
    const [invoice] = await tx
      .select()
      .from(invoices)
      .where(
        and(
          eq(invoices.organizationId, ctx.organizationId),
          eq(invoices.id, receipt.invoiceId),
        ),
      )
      .for('update');
    if (!invoice) return null;
    const [duplicate] = await tx
      .select()
      .from(invoicePayments)
      .where(
        and(
          eq(invoicePayments.organizationId, ctx.organizationId),
          eq(invoicePayments.id, input.idempotencyKey),
        ),
      );
    if (duplicate)
      return duplicate.reversesPaymentId === receipt.id &&
        duplicate.amountCents === -input.amountCents &&
        duplicate.reason === input.reason &&
        duplicate.actor === input.actor &&
        (!input.refundedOn ||
          duplicate.occurredAt.toISOString().slice(0, 10) === input.refundedOn)
        ? duplicate
        : null;
    const [refunds] = await tx
      .select({
        amount: sql<number>`coalesce(sum(${invoicePayments.amountCents}), 0)::int`,
      })
      .from(invoicePayments)
      .where(
        and(
          eq(invoicePayments.organizationId, ctx.organizationId),
          eq(invoicePayments.reversesPaymentId, receipt.id),
        ),
      );
    if (input.amountCents > receipt.amountCents + Number(refunds?.amount ?? 0))
      return null;
    const [refund] = await tx
      .insert(invoicePayments)
      .values({
        id: input.idempotencyKey,
        organizationId: ctx.organizationId,
        invoiceId: invoice.id,
        amountCents: -input.amountCents,
        ...(input.refundedOn
          ? { occurredAt: new Date(`${input.refundedOn}T12:00:00Z`) }
          : {}),
        reversesPaymentId: receipt.id,
        method: receipt.method,
        actor: input.actor,
        reason: input.reason,
      })
      .onConflictDoNothing()
      .returning();
    if (!refund) return null;
    await tx.insert(invoicePaymentAuditEvents).values({
      organizationId: ctx.organizationId,
      paymentId: refund.id,
      action: 'refund_manual',
      actor: input.actor,
      reason: input.reason,
    });
    const [paid] = await tx
      .select({
        amount: sql<number>`coalesce(sum(${invoicePayments.amountCents}), 0)::int`,
      })
      .from(invoicePayments)
      .where(
        and(
          eq(invoicePayments.organizationId, ctx.organizationId),
          eq(invoicePayments.invoiceId, invoice.id),
        ),
      );
    await tx
      .update(invoices)
      .set({
        status: deriveInvoiceStatus(
          invoice.totalCents,
          Number(paid?.amount ?? 0),
          invoice.status === 'cancelled',
        ),
      })
      .where(
        and(
          eq(invoices.organizationId, ctx.organizationId),
          eq(invoices.id, invoice.id),
        ),
      );
    await queueInvoiceNotification(tx, ctx.organizationId, invoice.id, {
      templateKey: 'refund',
      idempotencyKey: `refund:${refund.id}`,
      amountCents: input.amountCents,
    });
    return refund;
  });
}

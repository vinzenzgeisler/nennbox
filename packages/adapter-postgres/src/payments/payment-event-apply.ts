import { and, eq, sql } from 'drizzle-orm';
import type { PaymentProviderEvent, ProviderEventResult } from '@nennbox/core';
import { deriveInvoiceStatus } from '@nennbox/core';
import type { Database, TransactionDatabase } from '../database.js';
import {
  invoices,
  invoicePayments,
  invoicePaymentAuditEvents,
} from '../schema/billing.js';
import {
  checkoutSessions,
  paymentProviderEvents,
} from '../schema/provider-payments.js';
import { queuePaymentReceivedMail } from './payment-mail.js';
import { countActiveEntries } from '../entry-group-activity.js';
import { events } from '../schema/organization.js';
import { eventLifecycleAudit } from '../schema/event-lifecycle-audit.js';

const sumLedger = (
  tx: TransactionDatabase,
  organizationId: string,
  invoiceId: string,
) =>
  tx
    .select({
      amount: sql<number>`coalesce(sum(${invoicePayments.amountCents}), 0)::int`,
    })
    .from(invoicePayments)
    .where(
      and(
        eq(invoicePayments.organizationId, organizationId),
        eq(invoicePayments.invoiceId, invoiceId),
      ),
    )
    .then(([row]) => Number(row?.amount ?? 0));

/**
 * Applies one signed provider event inside the caller's transaction. The event
 * id is stored first, so a replay stops at the unique key before touching the
 * ledger. Money that was really received is always booked; a differing amount
 * is reported through the result instead of being dropped.
 */
export async function applyProviderEventInTransaction(
  db: Database,
  tx: TransactionDatabase,
  event: PaymentProviderEvent,
): Promise<ProviderEventResult> {
  const [invoice] = await tx
    .select()
    .from(invoices)
    .where(
      and(
        eq(invoices.organizationId, event.organizationId),
        eq(invoices.id, event.invoiceId),
      ),
    )
    .for('update');
  if (
    !invoice ||
    invoice.currency.toLowerCase() !== event.currency.toLowerCase()
  )
    return 'not_found';
  const [inserted] = await tx
    .insert(paymentProviderEvents)
    .values({
      organizationId: event.organizationId,
      provider: 'stripe',
      providerEventId: event.id,
      invoiceId: event.invoiceId,
      outcome: event.type,
      amountCents: event.amountCents,
      currency: event.currency.toLowerCase(),
      providerPaymentId: event.paymentId,
    })
    .onConflictDoNothing()
    .returning({ id: paymentProviderEvents.id });
  if (!inserted) return 'duplicate';
  let mismatch = false;
  if (event.type === 'succeeded') {
    if (event.amountCents <= 0)
      throw new Error('Stripe amount is not positive');
    const outstanding =
      invoice.totalCents -
      (await sumLedger(tx, event.organizationId, event.invoiceId));
    const existing = await tx
      .select({ id: invoicePayments.id })
      .from(invoicePayments)
      .where(
        and(
          eq(invoicePayments.organizationId, event.organizationId),
          eq(invoicePayments.invoiceId, event.invoiceId),
          eq(invoicePayments.providerPaymentId, event.paymentId),
        ),
      )
      .limit(1);
    if (existing.length) return 'duplicate';
    mismatch = event.amountCents !== outstanding;
    const cancelled =
      invoice.status === 'cancelled' ||
      (await countActiveEntries(
        tx,
        event.organizationId,
        invoice.registrationGroupId,
      )) === 0;
    const reason = cancelled
      ? `Zahlung nach Absage: ${event.paymentId}; manuelle Erstattung erforderlich`
      : mismatch
        ? `Stripe payment ${event.paymentId} (Betrag weicht vom offenen Betrag ab: erwartet ${outstanding}, erhalten ${event.amountCents} ${event.currency.toUpperCase()})`
        : `Stripe payment ${event.paymentId}`;
    const [payment] = await tx
      .insert(invoicePayments)
      .values({
        organizationId: event.organizationId,
        invoiceId: event.invoiceId,
        amountCents: event.amountCents,
        method: 'online',
        actor: 'stripe:webhook',
        reason,
        providerPaymentId: event.paymentId,
      })
      .returning({ id: invoicePayments.id });
    await tx.insert(invoicePaymentAuditEvents).values({
      organizationId: event.organizationId,
      paymentId: payment!.id,
      action: 'recorded',
      actor: 'stripe:webhook',
      reason,
    });
    await tx
      .update(invoices)
      .set({
        status:
          invoice.status === 'cancelled'
            ? 'cancelled'
            : deriveInvoiceStatus(
                invoice.totalCents,
                await sumLedger(tx, event.organizationId, event.invoiceId),
              ),
      })
      .where(
        and(
          eq(invoices.organizationId, event.organizationId),
          eq(invoices.id, event.invoiceId),
        ),
      );
    if (cancelled) {
      // Received funds must remain in the ledger, but never disappear on a withdrawn entry.
      // Reopen even a completed policy intent: late money needs an explicit office decision.
      // The intent only makes the case visible. The money was paid for a registration
      // that was already cancelled, so it is refundable in full: the refund rule does not
      // apply to it and the automatic refund never takes this intent.
      await tx.execute(sql`
        insert into payment_refund_intent (organization_id, invoice_id, entry_id, trigger, status, failure)
        select ${event.organizationId}, ${invoice.id}, e.id, 'late_payment', 'failed', 'payment_after_cancellation'
        from entry e where e.organization_id = ${event.organizationId} and e.registration_group_id = ${invoice.registrationGroupId}
        order by e.created_at limit 1
        on conflict (organization_id, invoice_id) where status in ('pending', 'processing', 'done')
        do update set trigger = 'late_payment', status = 'failed', failure = 'payment_after_cancellation', updated_at = now()`);
    } else await queuePaymentReceivedMail(db, tx, event);
  }
  // A terminal session state is never left again (database trigger), so a late
  // "expired" after "paid" cannot undo it. Without a session id (account-aware
  // providers may omit it) every open session of the invoice takes the state.
  await tx
    .update(checkoutSessions)
    .set({ status: event.type === 'succeeded' ? 'paid' : event.type })
    .where(
      and(
        eq(checkoutSessions.organizationId, event.organizationId),
        eq(checkoutSessions.invoiceId, event.invoiceId),
        event.sessionId
          ? eq(checkoutSessions.providerSessionId, event.sessionId)
          : eq(checkoutSessions.status, 'checkout_pending'),
      ),
    );
  // Archived events are read-only for operational data but accounting continues:
  // money that arrives later is booked and leaves a trace for the office.
  if (event.type === 'succeeded') {
    const [owner] = await tx
      .select({ status: events.status })
      .from(events)
      .where(
        and(
          eq(events.organizationId, event.organizationId),
          eq(events.id, invoice.eventId),
        ),
      );
    if (owner?.status === 'archived')
      await tx.insert(eventLifecycleAudit).values({
        organizationId: event.organizationId,
        eventId: invoice.eventId,
        action: 'late_payment_booked',
        actor: 'stripe:webhook',
        details: {
          invoiceId: invoice.id,
          amountCents: event.amountCents,
          currency: event.currency.toLowerCase(),
          amountMismatch: mismatch,
        },
      });
  }
  return mismatch ? 'applied_with_mismatch' : 'applied';
}

import { resolveParticipantLocale } from '@nennbox/contracts';
import { createBankStatementRepository } from './bank/bank-reconciliation.js';
import { createCashDeskRepository } from './cash/cash-desk.js';
import { sql } from 'drizzle-orm';
import type { PaymentsAreaRepository } from '@nennbox/core';
import { deriveInvoiceStatus } from '@nennbox/core';
import type { Database } from '../database.js';
import { loadMailBranding } from '../mail-branding.js';
import {
  auditMethodChange,
  needsConfirmation,
  previewMethodChange,
} from './payment-method-guard.js';
import { sendPaymentReminder } from './payment-reminders.js';
import {
  loadTimingSettings,
  saveTimingSettings,
} from './payment-timing-settings.js';
import {
  eventExists,
  loadActiveMethods,
  personNameSql,
  rowsOf,
} from './payments-area-common.js';
import { loadJournal } from './payments-journal.js';
import { loadPaymentOverview } from './payments-overview.js';
import { loadReceivableDetail } from './payments-receivable-detail.js';
import { listReceivables, loadReceivable } from './payments-receivables.js';
import {
  adjustIntentPercent,
  markIntentRefundedManually,
  reopenFailedIntent,
} from './payments-refund-actions.js';
import { loadRefundQueue } from './payments-refund-queue.js';
import { eventPaymentAudit } from '../schema/billing.js';

/**
 * The payment area (#285) over one database. `providerConfigured` says whether this server
 * can take online payments and refund them; it changes what the screens may offer.
 */
export function createPaymentsAreaRepository(
  db: Database,
  options: { providerConfigured: boolean },
): PaymentsAreaRepository {
  const { providerConfigured } = options;
  const methodsOf = async (organizationId: string, eventId: string) =>
    loadActiveMethods(db, organizationId, eventId, providerConfigured);
  const eventOfInvoice = async (organizationId: string, invoiceId: string) =>
    (await loadReceivable(db, organizationId, invoiceId))?.eventId ?? null;
  return {
    cash: createCashDeskRepository(db),
    bank: createBankStatementRepository(db),
    async activeMethods(ctx, eventId) {
      if (!(await eventExists(db, ctx.organizationId, eventId))) return null;
      return methodsOf(ctx.organizationId, eventId);
    },
    async overview(ctx, eventId) {
      if (!(await eventExists(db, ctx.organizationId, eventId))) return null;
      const queue = await loadRefundQueue(
        db,
        ctx.organizationId,
        eventId,
        providerConfigured,
        { limit: 500 },
      );
      const open = queue.items.filter((item) =>
        ['planned', 'executing', 'failed'].includes(item.status),
      );
      return loadPaymentOverview(db, ctx.organizationId, eventId, {
        activeMethods: await methodsOf(ctx.organizationId, eventId),
        refundsOpen: {
          count: open.length,
          cents: open.reduce((sum, item) => sum + (item.plannedCents ?? 0), 0),
        },
      });
    },
    async receivables(ctx, eventId, query) {
      if (!(await eventExists(db, ctx.organizationId, eventId))) return null;
      const activeMethods = await methodsOf(ctx.organizationId, eventId);
      return listReceivables(db, ctx.organizationId, eventId, query, {
        activeMethods,
        payLinkAvailable: activeMethods.online,
      });
    },
    async detail(ctx, invoiceId) {
      const eventId = await eventOfInvoice(ctx.organizationId, invoiceId);
      if (!eventId) return null;
      const activeMethods = await methodsOf(ctx.organizationId, eventId);
      const timing = await loadTimingSettings(db, ctx.organizationId, eventId);
      return loadReceivableDetail(db, ctx.organizationId, invoiceId, {
        activeMethods,
        payLinkAvailable: activeMethods.online,
        reminderLevels: timing.reminderLevels,
        canBook: ctx.permissions.has('payment:write'),
        canRefund: ctx.permissions.has('payment:refund'),
      });
    },
    async journal(ctx, eventId, query) {
      if (!(await eventExists(db, ctx.organizationId, eventId))) return null;
      return loadJournal(db, ctx.organizationId, eventId, query);
    },
    async refundQueue(ctx, eventId) {
      if (!(await eventExists(db, ctx.organizationId, eventId))) return null;
      return loadRefundQueue(
        db,
        ctx.organizationId,
        eventId,
        providerConfigured,
      );
    },
    async timing(ctx, eventId) {
      if (!(await eventExists(db, ctx.organizationId, eventId))) return null;
      return loadTimingSettings(db, ctx.organizationId, eventId);
    },
    saveTiming: (ctx, eventId, settings, actor) =>
      saveTimingSettings(db, ctx, eventId, settings, actor),
    async remind(ctx, invoiceId, actor, origin) {
      const detail = await this.detail(ctx, invoiceId);
      if (!detail) return { status: 'skipped', reason: 'not_found' };
      if (detail.nextReminderLevel === null)
        return { status: 'skipped', reason: 'not_due' };
      return sendPaymentReminder(db, ctx.organizationId, {
        invoiceId,
        level: detail.nextReminderLevel === 1 ? 1 : 2,
        mode: 'manual',
        actor,
        origin,
        providerConfigured,
      });
    },
    async cancelInvoice(ctx, invoiceId, reason, actor) {
      if (!ctx.permissions.has('payment:write')) throw new Error('Forbidden');
      if (!reason.trim()) return { ok: false, reason: 'invalid' };
      return db.transaction(async (tx) => {
        const [invoice] = rowsOf<{
          status: string;
          total_cents: number;
          event_status: string;
          net: number;
          pending: number;
        }>(
          await tx.execute(sql`select i.status, i.total_cents, ev.status as event_status,
              coalesce((select sum(p.amount_cents) from invoice_payment p where p.organization_id = i.organization_id and p.invoice_id = i.id), 0)::int as net,
              (select count(*)::int from payment_checkout_session s where s.organization_id = i.organization_id and s.invoice_id = i.id and s.status = 'checkout_pending'
                and (s.expires_at is null or s.expires_at > now())) as pending
            from invoice i join event ev on ev.organization_id = i.organization_id and ev.id = i.event_id
            where i.organization_id = ${ctx.organizationId} and i.id = ${invoiceId} for update of i`),
        );
        if (!invoice) return { ok: false, reason: 'not_found' };
        if (invoice.status === 'cancelled') return { ok: true };
        // Archived = frozen for the record: a cancellation rewrites the invoice document,
        // unlike a late payment, which stays bookable (guard_archived_invoice, 0071).
        if (invoice.event_status === 'archived')
          return { ok: false, reason: 'archived' };
        if (invoice.net !== 0 || invoice.pending > 0)
          return { ok: false, reason: 'has_payments' };
        await tx.execute(sql`update invoice set status = ${deriveInvoiceStatus(invoice.total_cents, 0, true)},
            cancelled_at = now(), cancelled_reason = ${reason.trim()}, cancelled_by = ${actor}
          where organization_id = ${ctx.organizationId} and id = ${invoiceId}`);
        return { ok: true };
      });
    },
    reopenRefund: (ctx, intentId) => reopenFailedIntent(db, ctx, intentId),
    adjustRefund: (ctx, input) => adjustIntentPercent(db, ctx, input),
    markRefundManual: (ctx, input) =>
      markIntentRefundedManually(db, ctx, input),
    async receipt(ctx, paymentId) {
      const [row] = rowsOf<{
        id: string;
        occurred_at: Date;
        amount_cents: number;
        method: string;
        currency: string;
        reference: string;
        event_id: string;
        event_name: string;
        language: string | null;
        payer: string;
        org_name: string;
      }>(
        await db.execute(sql`select p.id, p.occurred_at, p.amount_cents, p.method, i.currency, i.payment_reference as reference,
            i.event_id, ev.name as event_name, g.language, ${personNameSql('pe')} as payer, o.name as org_name
          from invoice_payment p
          join invoice i on i.organization_id = p.organization_id and i.id = p.invoice_id
          join event ev on ev.organization_id = i.organization_id and ev.id = i.event_id
          join organization o on o.id = i.organization_id
          join registration_group g on g.organization_id = i.organization_id and g.id = i.registration_group_id
          join person pe on pe.organization_id = g.organization_id and pe.id = g.person_id
          where p.organization_id = ${ctx.organizationId} and p.id = ${paymentId}`),
      );
      if (!row) return null;
      const branding = await loadMailBranding(
        db,
        ctx.organizationId,
        row.event_id,
      );
      return {
        kind: row.amount_cents >= 0 ? 'payment' : 'refund',
        receiptNumber: `B-${row.id.slice(0, 8).toUpperCase()}`,
        language: resolveParticipantLocale(row.language),
        receivedAt: new Date(row.occurred_at),
        amountCents: row.amount_cents,
        currency: row.currency,
        method: row.method,
        payerName: row.payer,
        eventName: row.event_name,
        paymentReference: row.reference,
        organizationName: branding.name ?? row.org_name,
        organizationAddress: branding.address ?? null,
        primaryColor: branding.color ?? '#1d4ed8',
      };
    },
    async auditExport(ctx, eventId, actor, details) {
      await db.insert(eventPaymentAudit).values({
        organizationId: ctx.organizationId,
        eventId,
        action: 'journal_exported',
        actor,
        details,
      });
    },
    async previewMethodChange(ctx, change) {
      const preview = await previewMethodChange(db, ctx.organizationId, change);
      return { ...preview, needsConfirmation: needsConfirmation(preview) };
    },
    async confirmMethodChange(ctx, actor, change) {
      const preview = await previewMethodChange(db, ctx.organizationId, change);
      await auditMethodChange(db, ctx.organizationId, actor, preview);
    },
  };
}

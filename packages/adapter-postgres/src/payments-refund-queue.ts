import { sql } from 'drizzle-orm';
import type { RefundQueue, RefundQueueItem } from '@nennbox/contracts';
import {
  refundDueCents,
  refundPercent,
  type RefundTrigger,
} from '@nennbox/core';
import { loadPaymentSettings } from './payment-settings.js';
import { personNameSql, rowsOf, type Reader } from './payments-area-common.js';
import { iso } from './payments-receivables.js';

interface RawIntent {
  id: string;
  invoice_id: string;
  payment_reference: string;
  currency: string;
  event_id: string;
  starts_on: string;
  payer_name: string;
  payer_email: string | null;
  entry_label: string;
  trigger: RefundQueueItem['trigger'];
  status: string;
  failure: string | null;
  percent: number | null;
  percent_override: number | null;
  override_reason: string | null;
  refunded_cents: number;
  cancelled_at: Date;
  created_at: Date;
  updated_at: Date;
  needs_review: boolean;
}

const STATUS: Record<string, RefundQueueItem['status']> = {
  pending: 'planned',
  processing: 'executing',
  failed: 'failed',
  done: 'done',
};
/** Failures that need a decision in the entry detail, not another attempt. */
const REVIEW_FAILURES = new Set(['needs_review']);

/** The refund queue of one event: automatic refunds after cancellation, with what is planned and what failed. */
export async function loadRefundQueue(
  db: Reader,
  organizationId: string,
  eventId: string,
  providerAvailable: boolean,
  options: { limit?: number } = {},
): Promise<RefundQueue> {
  const rows = rowsOf<RawIntent>(
    await db.execute(sql`select r.id, r.invoice_id, i.payment_reference, i.currency, i.event_id, ev.starts_on::text as starts_on,
        ${personNameSql('p')} as payer_name, g.contact_email as payer_email,
        concat_ws(' · ', nullif(btrim(concat_ws(' ', d.first_name, d.last_name)), ''), e.assigned_start_number, c.name) as entry_label,
        r.trigger, r.status, r.failure, r.percent, r.percent_override, r.override_reason, r.refunded_cents,
        r.cancelled_at, r.created_at, r.updated_at,
        exists (select 1 from payment_refund_reservation v where v.organization_id = r.organization_id and v.intent_id = r.id
          and v.status = 'reserved' and (v.needs_review_at is not null or v.execution_uncertain)) as needs_review
      from payment_refund_intent r
      join invoice i on i.organization_id = r.organization_id and i.id = r.invoice_id
      join event ev on ev.organization_id = i.organization_id and ev.id = i.event_id
      join registration_group g on g.organization_id = i.organization_id and g.id = i.registration_group_id
      join person p on p.organization_id = g.organization_id and p.id = g.person_id
      join entry e on e.organization_id = r.organization_id and e.id = r.entry_id
      join person d on d.organization_id = e.organization_id and d.id = e.driver_person_id
      join event_class c on c.organization_id = e.organization_id and c.event_id = e.event_id and c.id = e.class_id
      where r.organization_id = ${organizationId} and i.event_id = ${eventId} and r.status in ('pending','processing','failed','done')
      order by case r.status when 'failed' then 0 when 'processing' then 1 when 'pending' then 2 else 3 end, r.updated_at desc
      limit ${options.limit ?? 200}`),
  );
  const settings = rows.length
    ? await loadPaymentSettings(db, organizationId, eventId)
    : null;
  const items: RefundQueueItem[] = [];
  for (const row of rows) {
    const payments = rowsOf<{ refundable: number; paid: number }>(
      await db.execute(sql`select sum(p.amount_cents)::int as refundable,
          coalesce(sum(p.amount_cents) filter (where p.provider_refund_id is null and p.amount_cents > 0), 0)::int as paid
        from invoice_payment p where p.organization_id = ${organizationId} and p.invoice_id = ${row.invoice_id}
          and p.provider_payment_id is not null
        group by p.provider_payment_id having sum(p.amount_cents) > 0`),
    );
    const policyPercent = settings
      ? refundPercent(
          settings.refundPolicy,
          row.trigger as RefundTrigger,
          new Date(row.cancelled_at),
          row.starts_on,
        )
      : null;
    const percent = row.percent_override ?? row.percent ?? policyPercent;
    const open = row.status === 'pending' || row.status === 'failed';
    items.push({
      id: row.id,
      invoiceId: row.invoice_id,
      paymentReference: row.payment_reference,
      payer: { name: row.payer_name, email: row.payer_email },
      entryLabel: row.entry_label,
      trigger: row.trigger,
      status: STATUS[row.status]!,
      failure: row.failure,
      percent,
      percentOverride: row.percent_override,
      overrideReason: row.override_reason,
      paidOnlineCents: payments.reduce((sum, p) => sum + p.paid, 0),
      plannedCents:
        percent === null || row.status === 'done'
          ? null
          : payments.reduce(
              (sum, p) => sum + refundDueCents(p.paid, p.refundable, percent),
              0,
            ),
      refundedCents: row.refunded_cents,
      currency: row.currency,
      createdAt: iso(row.created_at),
      updatedAt: iso(row.updated_at),
      canExecute:
        providerAvailable &&
        open &&
        row.trigger !== 'late_payment' &&
        !row.needs_review &&
        !REVIEW_FAILURES.has(row.failure ?? ''),
      canMarkManual:
        open && !row.needs_review && !REVIEW_FAILURES.has(row.failure ?? ''),
      canAdjust: open && row.trigger !== 'late_payment' && !row.needs_review,
    });
  }
  return { items, providerAvailable };
}

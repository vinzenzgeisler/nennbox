import { and, eq, inArray, sql } from 'drizzle-orm';
import type { AdminEntryInvoice, RequestContext } from '@nennbox/core';
import type { Database } from './database.js';
import { invoices } from './schema/billing.js';

/** Invoice and paid amount per registration group; one invoice can cover several entries. */
export async function loadInvoiceSummaries(
  db: Pick<Database, 'select'>,
  ctx: RequestContext,
  groupIds: string[],
): Promise<Map<string, AdminEntryInvoice>> {
  const rows = await db
    .select({
      groupId: invoices.registrationGroupId,
      id: invoices.id,
      paymentReference: invoices.paymentReference,
      currency: invoices.currency,
      totalCents: invoices.totalCents,
      status: invoices.status,
      paidAt: invoices.paidAt,
      paidCents: sql<number>`coalesce((select sum(p.amount_cents) from invoice_payment p where p.organization_id = invoice.organization_id and p.invoice_id = invoice.id), 0)::int`,
      manualPayments: sql<
        Array<{ paymentId: string; refundableCents: number }>
      >`coalesce((select jsonb_agg(jsonb_build_object('paymentId', p.id, 'refundableCents', p.amount_cents + coalesce((select sum(r.amount_cents) from invoice_payment r where r.organization_id = p.organization_id and r.reverses_payment_id = p.id), 0))) from invoice_payment p where p.organization_id = invoice.organization_id and p.invoice_id = invoice.id and p.method = 'manual' and p.provider_payment_id is null and p.amount_cents > 0 and p.reverses_payment_id is null and p.amount_cents + coalesce((select sum(r.amount_cents) from invoice_payment r where r.organization_id = p.organization_id and r.reverses_payment_id = p.id), 0) > 0), '[]'::jsonb)`,
      providerPayments: sql<
        AdminEntryInvoice['providerPayments']
      >`coalesce((select jsonb_agg(jsonb_build_object('providerPaymentId', refundable.provider_payment_id, 'refundableCents', refundable.refundable_cents)) from (select p.provider_payment_id, sum(p.amount_cents)::int as refundable_cents from invoice_payment p where p.organization_id = invoice.organization_id and p.invoice_id = invoice.id and p.provider_payment_id is not null group by p.provider_payment_id having sum(p.amount_cents) > 0) refundable), '[]'::jsonb)`,
      refundIntent: sql<
        AdminEntryInvoice['refundIntent']
      >`(select jsonb_build_object('status', i.status, 'percent', i.percent, 'refundedCents', i.refunded_cents, 'failure', i.failure) from payment_refund_intent i where i.organization_id = invoice.organization_id and i.invoice_id = invoice.id order by i.created_at desc limit 1)`,
      stuckRefunds: sql<
        NonNullable<AdminEntryInvoice['stuckRefunds']>
      >`coalesce((select jsonb_agg(jsonb_build_object('key', r.idempotency_key, 'providerPaymentId', r.provider_payment_id, 'amountCents', r.amount_cents, 'providerRefundId', r.provider_refund_id) order by r.created_at) from payment_refund_reservation r where r.organization_id = invoice.organization_id and r.invoice_id = invoice.id and r.status = 'reserved' and (r.needs_review_at is not null or (r.provider_refund_id is not null and r.updated_at < now() - interval '2 minutes'))), '[]'::jsonb)`,
    })
    .from(invoices)
    .where(
      and(
        eq(invoices.organizationId, ctx.organizationId),
        inArray(invoices.registrationGroupId, groupIds),
      ),
    );
  return new Map(
    rows.map(({ groupId, ...invoice }) => [
      groupId,
      {
        ...invoice,
        paidAt: invoice.paidAt?.toISOString() ?? null,
        refundIntent: invoice.refundIntent ?? null,
        status: invoice.status as AdminEntryInvoice['status'],
      },
    ]),
  );
}

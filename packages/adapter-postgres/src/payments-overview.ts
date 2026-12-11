import { sql } from 'drizzle-orm';
import type { ActiveMethods, PaymentOverview } from '@nennbox/contracts';
import { rowsOf, type Reader } from './payments-area-common.js';

const LEDGER = sql`left join lateral (
  select coalesce(sum(lp.amount_cents), 0)::int as net
  from invoice_payment lp where lp.organization_id = i.organization_id and lp.invoice_id = i.id) l on true`;

/** Plain-language method of a ledger method; `manual` rows are older bank transfers. */
const GROUPED_METHOD = sql`case p.method when 'manual' then 'transfer' else p.method end`;

/** Soll, Ist and open amounts of one event's invoices; the overview of the event and of the payment area read the same figures. */
export async function loadInvoiceTotals(
  db: Reader,
  organizationId: string,
  eventId: string,
) {
  const [totals] = rowsOf<{
    currency: string | null;
    invoiced: number;
    received: number;
    open: number;
    open_count: number;
    overdue: number;
    overdue_count: number;
  }>(
    await db.execute(sql`select
      (array_agg(i.currency order by i.created_at))[1] as currency,
      coalesce(sum(i.total_cents) filter (where i.status <> 'cancelled'), 0)::int as invoiced,
      coalesce(sum(l.net), 0)::int as received,
      coalesce(sum(greatest(i.total_cents - l.net, 0)) filter (where i.status in ('open','partially_paid')), 0)::int as open,
      (count(*) filter (where i.status in ('open','partially_paid') and i.total_cents > l.net))::int as open_count,
      coalesce(sum(greatest(i.total_cents - l.net, 0)) filter (where i.status in ('open','partially_paid') and i.due_at < now()), 0)::int as overdue,
      (count(*) filter (where i.status in ('open','partially_paid') and i.total_cents > l.net and i.due_at < now()))::int as overdue_count
      from invoice i ${LEDGER}
      where i.organization_id = ${organizationId} and i.event_id = ${eventId}`),
  );
  return {
    currency: totals?.currency ?? null,
    invoiced: totals?.invoiced ?? 0,
    received: totals?.received ?? 0,
    open: totals?.open ?? 0,
    open_count: totals?.open_count ?? 0,
    overdue: totals?.overdue ?? 0,
    overdue_count: totals?.overdue_count ?? 0,
  };
}

/** Soll, Ist, Offen and the distribution behind the "Überblick" of the payment area. */
export async function loadPaymentOverview(
  db: Reader,
  organizationId: string,
  eventId: string,
  context: {
    activeMethods: ActiveMethods;
    refundsOpen: { count: number; cents: number };
  },
): Promise<PaymentOverview> {
  const totals = await loadInvoiceTotals(db, organizationId, eventId);
  const [refunds] = rowsOf<{ refunded: number }>(
    await db.execute(sql`select coalesce(-sum(p.amount_cents), 0)::int as refunded
      from invoice_payment p join invoice i on i.organization_id = p.organization_id and i.id = p.invoice_id
      where p.organization_id = ${organizationId} and i.event_id = ${eventId} and p.amount_cents < 0
        and not exists (select 1 from invoice_payment_audit_event a where a.organization_id = p.organization_id
          and a.payment_id = p.id and a.action = 'reversal')`),
  );
  const byMethod = rowsOf<{ method: string; cents: number; count: number }>(
    await db.execute(sql`select ${GROUPED_METHOD} as method, sum(p.amount_cents)::int as cents,
        (count(*) filter (where p.amount_cents > 0))::int as count
      from invoice_payment p join invoice i on i.organization_id = p.organization_id and i.id = p.invoice_id
      where p.organization_id = ${organizationId} and i.event_id = ${eventId}
      group by 1 order by 1`),
  );
  const inflow = rowsOf<{ day: string; cents: number }>(
    await db.execute(sql`select to_char((p.occurred_at at time zone 'Europe/Berlin')::date, 'YYYY-MM-DD') as day,
        sum(p.amount_cents)::int as cents
      from invoice_payment p join invoice i on i.organization_id = p.organization_id and i.id = p.invoice_id
      where p.organization_id = ${organizationId} and i.event_id = ${eventId}
        and p.occurred_at > now() - interval '120 days'
      group by 1 order by 1`),
  );
  const [attention] = rowsOf<{
    failed: number;
    expired: number;
    pending: number;
    bank_open: number;
  }>(
    await db.execute(sql`select
      (select count(*)::int from payment_refund_intent r join invoice i on i.organization_id = r.organization_id and i.id = r.invoice_id
        where r.organization_id = ${organizationId} and i.event_id = ${eventId} and r.status = 'failed')
      + (select count(*)::int from payment_refund_reservation v join invoice i on i.organization_id = v.organization_id and i.id = v.invoice_id
        where v.organization_id = ${organizationId} and i.event_id = ${eventId} and v.status = 'reserved' and v.needs_review_at is not null) as failed,
      (select count(distinct s.invoice_id)::int from payment_checkout_session s join invoice i on i.organization_id = s.organization_id and i.id = s.invoice_id
        ${LEDGER}
        where s.organization_id = ${organizationId} and i.event_id = ${eventId} and s.status = 'expired'
          and i.status in ('open','partially_paid') and i.total_cents > l.net) as expired,
      (select count(distinct s.invoice_id)::int from payment_checkout_session s join invoice i on i.organization_id = s.organization_id and i.id = s.invoice_id
        where s.organization_id = ${organizationId} and i.event_id = ${eventId} and s.status = 'checkout_pending'
          and (s.expires_at is null or s.expires_at > now())) as pending,
      (select count(*)::int from bank_statement_line b
        where b.organization_id = ${organizationId} and b.event_id = ${eventId}
          and (b.status = 'open' or (b.status = 'booked' and exists (select 1 from invoice_payment r
            where r.organization_id = b.organization_id and r.reverses_payment_id = b.payment_id)))) as bank_open`),
  );
  const methods = new Map(byMethod.map((row) => [row.method, row]));
  return {
    currency: totals.currency ?? 'EUR',
    activeMethods: context.activeMethods,
    totals: {
      invoicedCents: totals.invoiced,
      receivedCents: totals.received,
      openCents: totals.open,
      openCount: totals.open_count,
      overdueCents: totals.overdue,
      overdueCount: totals.overdue_count,
      refundsOpenCents: context.refundsOpen.cents,
      refundsOpenCount: context.refundsOpen.count,
      refundedCents: refunds?.refunded ?? 0,
    },
    byMethod: (['transfer', 'online', 'cash', 'card'] as const).map(
      (method) => ({
        method,
        cents: methods.get(method)?.cents ?? 0,
        count: methods.get(method)?.count ?? 0,
      }),
    ),
    inflow: inflow.map((row) => ({ date: row.day, cents: row.cents })),
    attention: {
      failedRefunds: attention?.failed ?? 0,
      expiredCheckouts: attention?.expired ?? 0,
      pendingCheckouts: attention?.pending ?? 0,
      overdueInvoices: totals.overdue_count,
      unassignedBankLines: attention?.bank_open ?? 0,
    },
  };
}

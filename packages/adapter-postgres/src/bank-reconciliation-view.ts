import { sql } from 'drizzle-orm';
import {
  matchBankLine,
  type BankLineList,
  type BankLineQuery,
  type BankLineStatus,
  type BankLineView,
  type BankMatchCandidate,
  type BankProposal,
} from '@nennbox/core';
import { personNameSql, rowsOf, type Reader } from './payments-area-common.js';

interface LineRow {
  id: string;
  import_id: string;
  status: BankLineStatus;
  booking_date: string;
  amount_cents: number;
  currency: string;
  payer_name: string | null;
  payer_iban: string | null;
  remittance: string;
  payment_id: string | null;
  resolved_at: Date | null;
  ignore_reason: string | null;
  invoice_id: string | null;
  invoice_reference: string | null;
  invoice_payer: string | null;
  invoice_open: number | null;
  reversed: boolean;
}

/** All invoices of the event with what was received; paid and cancelled ones too, so duplicates are recognized. */
export async function loadMatchCandidates(
  db: Reader,
  organizationId: string,
  eventId: string,
): Promise<BankMatchCandidate[]> {
  const rows = rowsOf<{
    id: string;
    payment_reference: string;
    currency: string;
    total_cents: number;
    status: string;
    received: number;
    payer_name: string;
  }>(
    await db.execute(sql`
      select i.id, i.payment_reference, i.currency, i.total_cents, i.status,
        coalesce((select sum(lp.amount_cents) from invoice_payment lp
          where lp.organization_id = i.organization_id and lp.invoice_id = i.id), 0)::int as received,
        ${personNameSql('p')} as payer_name
      from invoice i
      join registration_group g on g.organization_id = i.organization_id and g.id = i.registration_group_id
      join person p on p.organization_id = g.organization_id and p.id = g.person_id
      where i.organization_id = ${organizationId} and i.event_id = ${eventId}`),
  );
  return rows.map((row) => ({
    invoiceId: row.id,
    paymentReference: row.payment_reference,
    payerName: row.payer_name,
    currency: row.currency,
    totalCents: row.total_cents,
    receivedCents: row.received,
    cancelled: row.status === 'cancelled',
  }));
}

/** A booked line whose payment was reversed in the payments area: the money is unassigned again. */
const REVERSED = sql`(l.status = 'booked' and exists (select 1 from invoice_payment r
  where r.organization_id = l.organization_id and r.reverses_payment_id = l.payment_id))`;

const SELECT = sql`select l.id, l.import_id, l.status, l.booking_date::text as booking_date, l.amount_cents,
  l.currency, l.payer_name, l.payer_iban, l.remittance, l.payment_id, l.resolved_at, l.ignore_reason,
  ${REVERSED} as reversed,
  i.id as invoice_id, i.payment_reference as invoice_reference,
  case when p.id is null then null else ${personNameSql('p')} end as invoice_payer,
  case when i.id is null then null else greatest(i.total_cents - coalesce((select sum(lp.amount_cents)
    from invoice_payment lp where lp.organization_id = i.organization_id and lp.invoice_id = i.id), 0), 0)::int end as invoice_open
  from bank_statement_line l
  left join invoice_payment ip on ip.organization_id = l.organization_id and ip.id = l.payment_id
  left join invoice i on i.organization_id = ip.organization_id and i.id = ip.invoice_id
  left join registration_group g on g.organization_id = i.organization_id and g.id = i.registration_group_id
  left join person p on p.organization_id = g.organization_id and p.id = g.person_id`;

const viewOf = (
  row: LineRow,
  proposal: BankProposal | null,
  candidates: ReadonlyMap<string, BankMatchCandidate>,
): BankLineView => {
  const proposed = proposal?.invoiceId
    ? candidates.get(proposal.invoiceId)
    : undefined;
  return {
    id: row.id,
    importId: row.import_id,
    status: row.status,
    bookingDate: row.booking_date,
    amountCents: row.amount_cents,
    currency: row.currency,
    payerName: row.payer_name,
    payerIban: row.payer_iban,
    remittance: row.remittance,
    proposal,
    invoice: proposed
      ? {
          id: proposed.invoiceId,
          paymentReference: proposed.paymentReference,
          payerName: proposed.payerName,
          openCents: Math.max(proposed.totalCents - proposed.receivedCents, 0),
        }
      : row.invoice_id
        ? {
            id: row.invoice_id,
            paymentReference: row.invoice_reference ?? '',
            payerName: row.invoice_payer ?? '',
            openCents: row.invoice_open ?? 0,
          }
        : null,
    bookingReversed: row.reversed,
    paymentId: row.payment_id,
    resolvedAt: row.resolved_at
      ? new Date(row.resolved_at).toISOString()
      : null,
    ignoreReason: row.ignore_reason,
  };
};

/**
 * Open lines with their proposals computed against the current invoices, plus the
 * resolved lines of the requested page. Proposals are never stored, so they cannot go stale.
 */
export async function loadBankLines(
  db: Reader,
  organizationId: string,
  eventId: string,
  query: BankLineQuery,
): Promise<BankLineList> {
  const candidates = await loadMatchCandidates(db, organizationId, eventId);
  const byId = new Map(candidates.map((c) => [c.invoiceId, c]));
  const open = rowsOf<LineRow>(
    await db.execute(sql`${SELECT}
      where l.organization_id = ${organizationId} and l.event_id = ${eventId} and l.status = 'open'
      order by l.booking_date desc, l.created_at, l.id`),
  ).map((row) => ({
    row,
    proposal: matchBankLine(
      {
        bookingDate: row.booking_date,
        amountCents: row.amount_cents,
        currency: row.currency,
        payerName: row.payer_name,
        payerIban: row.payer_iban,
        remittance: row.remittance,
        creditorReference: null,
        bankReference: null,
      },
      candidates,
    ),
  }));
  const [resolved] = rowsOf<{
    booked: number;
    reversed: number;
    reversed_cents: number;
    ignored: number;
  }>(
    await db.execute(sql`
      select count(*) filter (where l.status = 'booked' and not ${REVERSED})::int as booked,
        count(*) filter (where ${REVERSED})::int as reversed,
        coalesce(sum(l.amount_cents) filter (where ${REVERSED}), 0)::int as reversed_cents,
        count(*) filter (where l.status = 'ignored')::int as ignored
      from bank_statement_line l where l.organization_id = ${organizationId} and l.event_id = ${eventId}`),
  );
  const count = (confidence: BankProposal['confidence']) =>
    open.filter((item) => item.proposal.confidence === confidence).length;
  const counts = {
    certain: count('certain'),
    check: count('check'),
    none: count('none'),
    booked: resolved?.booked ?? 0,
    reversed: resolved?.reversed ?? 0,
    ignored: resolved?.ignored ?? 0,
  };
  const openCents =
    open.reduce((sum, item) => sum + item.row.amount_cents, 0) +
    (resolved?.reversed_cents ?? 0);
  if (['booked', 'reversed', 'ignored'].includes(query.bucket)) {
    const rows = rowsOf<LineRow>(
      await db.execute(sql`${SELECT}
        where l.organization_id = ${organizationId} and l.event_id = ${eventId}
          and ${
            query.bucket === 'reversed'
              ? REVERSED
              : query.bucket === 'booked'
                ? sql`(l.status = 'booked' and not ${REVERSED})`
                : sql`l.status = 'ignored'`
          }
        order by l.resolved_at desc, l.id limit ${query.limit} offset ${query.offset}`),
    );
    return {
      counts,
      openCents,
      total: counts[query.bucket as 'booked' | 'reversed' | 'ignored'],
      items: rows.map((row) => viewOf(row, null, new Map())),
    };
  }
  const selected = open.filter(
    (item) => item.proposal.confidence === query.bucket,
  );
  return {
    counts,
    openCents,
    total: selected.length,
    items: selected
      .slice(query.offset, query.offset + query.limit)
      .map((item) => viewOf(item.row, item.proposal, byId)),
  };
}

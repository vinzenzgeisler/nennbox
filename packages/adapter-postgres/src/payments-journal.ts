import { sql, type SQL } from 'drizzle-orm';
import type { JournalPage } from '@nennbox/contracts';
import {
  personNameSql,
  resolveActorNames,
  rowsOf,
  type Reader,
} from './payments-area-common.js';
import {
  LEDGER_COLUMNS,
  mapLedgerRow,
  type RawLedgerRow,
} from './payments-receivable-detail.js';

export interface JournalQuery {
  from?: string | undefined;
  to?: string | undefined;
  method?: 'transfer' | 'online' | 'cash' | 'card' | undefined;
  kind?: 'payment' | 'refund' | 'correction' | undefined;
  limit: number;
  offset: number;
}

/** The club's books use local calendar days. */
const LOCAL_DAY = sql`(p.occurred_at at time zone 'Europe/Berlin')::date`;
const METHODS = {
  transfer: ['manual', 'transfer'],
  online: ['online'],
  cash: ['cash'],
  card: ['card'],
};
const IS_CORRECTION = sql`exists (select 1 from invoice_payment_audit_event a where a.organization_id = p.organization_id and a.payment_id = p.id and a.action = 'reversal')`;

function where(
  organizationId: string,
  eventId: string,
  query: JournalQuery,
): SQL {
  const parts: SQL[] = [
    sql`p.organization_id = ${organizationId}`,
    sql`i.event_id = ${eventId}`,
  ];
  if (query.from) parts.push(sql`${LOCAL_DAY} >= ${query.from}::date`);
  if (query.to) parts.push(sql`${LOCAL_DAY} <= ${query.to}::date`);
  if (query.method)
    parts.push(sql`p.method = any(${METHODS[query.method]}::text[])`);
  if (query.kind === 'payment') parts.push(sql`p.amount_cents > 0`);
  if (query.kind === 'refund')
    parts.push(sql`p.amount_cents < 0 and not ${IS_CORRECTION}`);
  if (query.kind === 'correction')
    parts.push(sql`p.amount_cents < 0 and ${IS_CORRECTION}`);
  return sql.join(parts, sql` and `);
}

const FROM = sql`from invoice_payment p
  join invoice i on i.organization_id = p.organization_id and i.id = p.invoice_id
  join registration_group g on g.organization_id = i.organization_id and g.id = i.registration_group_id
  join person pe on pe.organization_id = g.organization_id and pe.id = g.person_id`;

type RawJournalRow = RawLedgerRow & {
  invoice_id: string;
  payment_reference: string;
  currency: string;
  payer_name: string;
};

/** Chronological books of one event: receipts, refunds and corrections, newest first. */
export async function loadJournal(
  db: Reader,
  organizationId: string,
  eventId: string,
  query: JournalQuery,
): Promise<JournalPage> {
  const filter = where(organizationId, eventId, query);
  const rows = rowsOf<RawJournalRow>(
    await db.execute(sql`select ${LEDGER_COLUMNS}, i.id as invoice_id, i.payment_reference, i.currency,
        ${personNameSql('pe')} as payer_name
      ${FROM} where ${filter}
      order by p.occurred_at desc, p.id desc limit ${query.limit} offset ${query.offset}`),
  );
  const [sums] = rowsOf<{
    total: number;
    received: number;
    refunded: number;
    corrected: number;
  }>(
    await db.execute(sql`select count(*)::int as total,
      coalesce(sum(p.amount_cents) filter (where p.amount_cents > 0), 0)::int as received,
      coalesce(-sum(p.amount_cents) filter (where p.amount_cents < 0 and not ${IS_CORRECTION}), 0)::int as refunded,
      coalesce(-sum(p.amount_cents) filter (where p.amount_cents < 0 and ${IS_CORRECTION}), 0)::int as corrected
      ${FROM} where ${filter}`),
  );
  const names = await resolveActorNames(
    db,
    rows.map((row) => row.actor),
  );
  const received = sums?.received ?? 0;
  const refunded = sums?.refunded ?? 0;
  const corrected = sums?.corrected ?? 0;
  return {
    items: rows.map((row) => ({
      ...mapLedgerRow(row, row.currency, names),
      invoiceId: row.invoice_id,
      paymentReference: row.payment_reference,
      payerName: row.payer_name,
    })),
    total: sums?.total ?? 0,
    limit: query.limit,
    offset: query.offset,
    sums: {
      receivedCents: received,
      refundedCents: refunded,
      correctedCents: corrected,
      netCents: received - refunded - corrected,
    },
  };
}

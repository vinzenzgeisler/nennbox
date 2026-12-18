import { sql, type SQL } from 'drizzle-orm';
import type {
  ActiveMethods,
  GroupEntry,
  LedgerMethod,
  Receivable,
  ReceivableList,
  ReminderSummary,
} from '@nennbox/contracts';
import { uuidPattern } from '../database.js';
import {
  personNameSql,
  actorLabel,
  resolveActorNames,
  rowsOf,
  type Reader,
} from './payments-area-common.js';

export interface ReceivableQuery {
  scope: 'open' | 'paid' | 'all';
  filter?: 'overdue' | 'partial' | undefined;
  classId?: string | undefined;
  method?: 'transfer' | 'online' | 'onsite' | 'none' | undefined;
  entryStatus?: string | undefined;
  search?: string | undefined;
  sort: 'due' | 'open' | 'payer' | 'reference';
  limit: number;
  offset: number;
}

export const iso = (value: unknown): string =>
  new Date(value as string | Date).toISOString();

const METHOD_GROUPS: Record<string, string[]> = {
  transfer: ['manual', 'transfer'],
  online: ['online'],
  onsite: ['cash', 'card'],
};

/** Ledger totals of one invoice; the sum over all rows is what was received net of refunds. */
const LEDGER = sql`left join lateral (
  select coalesce(sum(lp.amount_cents), 0)::int as net,
    array_remove(array_agg(distinct lp.method) filter (where lp.amount_cents > 0), null) as methods
  from invoice_payment lp where lp.organization_id = i.organization_id and lp.invoice_id = i.id) l on true`;

const FROM = sql`from invoice i
  join registration_group g on g.organization_id = i.organization_id and g.id = i.registration_group_id
  join person p on p.organization_id = g.organization_id and p.id = g.person_id
  ${LEDGER}`;

function conditions(
  organizationId: string,
  eventId: string,
  query: ReceivableQuery,
): SQL {
  const parts: SQL[] = [
    sql`i.organization_id = ${organizationId}`,
    sql`i.event_id = ${eventId}`,
  ];
  if (query.scope === 'open')
    parts.push(
      sql`i.status in ('open','partially_paid') and i.total_cents > l.net`,
    );
  else if (query.scope === 'paid')
    parts.push(sql`i.status <> 'cancelled' and i.total_cents <= l.net`);
  if (query.filter === 'overdue')
    parts.push(
      sql`i.status in ('open','partially_paid') and i.total_cents > l.net and i.due_at < now()`,
    );
  if (query.filter === 'partial') parts.push(sql`i.status = 'partially_paid'`);
  if (query.classId && uuidPattern.test(query.classId))
    parts.push(
      sql`exists (select 1 from entry e where e.organization_id = i.organization_id and e.registration_group_id = i.registration_group_id and e.deleted_at is null and e.class_id = ${query.classId})`,
    );
  if (query.entryStatus)
    parts.push(
      sql`exists (select 1 from entry e where e.organization_id = i.organization_id and e.registration_group_id = i.registration_group_id and e.deleted_at is null and e.acceptance_status = ${query.entryStatus})`,
    );
  if (query.method === 'none') parts.push(sql`l.methods is null`);
  else if (query.method)
    parts.push(sql`l.methods && ${METHOD_GROUPS[query.method]!}::text[]`);
  const term = query.search?.trim();
  if (term) {
    const like = `%${term.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
    parts.push(sql`(
      i.payment_reference ilike ${like}
      or ${personNameSql('p')} ilike ${like}
      or g.contact_email ilike ${like}
      or exists (select 1 from entry e join person d on d.organization_id = e.organization_id and d.id = e.driver_person_id
        where e.organization_id = i.organization_id and e.registration_group_id = i.registration_group_id and e.deleted_at is null
          and (e.id::text = ${term} or concat_ws(' ', d.first_name, d.last_name) ilike ${like} or e.assigned_start_number ilike ${like} or e.orga_code ilike ${like})))`);
  }
  return sql.join(parts, sql` and `);
}

const ORDER: Record<ReceivableQuery['sort'], SQL> = {
  due: sql`(i.due_at is null), i.due_at asc, i.payment_reference asc`,
  open: sql`(i.total_cents - l.net) desc, i.payment_reference asc`,
  payer: sql`${personNameSql('p')} asc, i.payment_reference asc`,
  reference: sql`i.payment_reference asc`,
};

interface RawReceivable {
  id: string;
  event_id: string;
  payment_reference: string;
  status: Receivable['status'];
  currency: string;
  total_cents: number;
  net: number;
  due_at: Date | null;
  payer_name: string;
  payer_email: string | null;
  methods: LedgerMethod[] | null;
  reminder_count: number;
  checkout_pending: boolean;
  last_reminder_id: string | null;
  last_reminder_level: number | null;
  last_reminder_mode: 'manual' | 'automatic' | null;
  last_reminder_actor: string | null;
  last_reminder_at: Date | null;
}

const SELECT = sql`select i.id, i.event_id, i.payment_reference, i.status, i.currency, i.total_cents, l.net, i.due_at,
  ${personNameSql('p')} as payer_name, g.contact_email as payer_email, l.methods,
  (select count(*)::int from invoice_reminder r where r.organization_id = i.organization_id and r.invoice_id = i.id) as reminder_count,
  exists (select 1 from payment_checkout_session s where s.organization_id = i.organization_id and s.invoice_id = i.id
    and s.status = 'checkout_pending' and (s.expires_at is null or s.expires_at > now())) as checkout_pending,
  lr.id as last_reminder_id, lr.level as last_reminder_level, lr.mode as last_reminder_mode,
  lr.actor as last_reminder_actor, lr.created_at as last_reminder_at
  ${FROM}
  left join lateral (select r.id, r.level, r.mode, r.actor, r.created_at from invoice_reminder r
    where r.organization_id = i.organization_id and r.invoice_id = i.id order by r.created_at desc limit 1) lr on true`;

/** Entries of registration groups: only what the treasurer needs to recognise the payer's entries. */
export async function loadGroupEntries(
  db: Reader,
  organizationId: string,
  invoiceIds: readonly string[],
): Promise<Map<string, GroupEntry[]>> {
  const map = new Map<string, GroupEntry[]>();
  if (!invoiceIds.length) return map;
  const rows = rowsOf<{
    invoice_id: string;
    id: string;
    driver_name: string;
    class_name: string;
    start_number: string | null;
    orga_code: string;
    acceptance_status: string;
  }>(
    await db.execute(sql`
      select i.id as invoice_id, e.id,
        case when d.deleted_at is not null then '[gelöscht]' else btrim(concat_ws(' ', d.first_name, d.last_name)) end as driver_name,
        c.name as class_name, e.assigned_start_number as start_number, e.orga_code, e.acceptance_status
      from invoice i
      join entry e on e.organization_id = i.organization_id and e.registration_group_id = i.registration_group_id and e.deleted_at is null
      join person d on d.organization_id = e.organization_id and d.id = e.driver_person_id
      join event_class c on c.organization_id = e.organization_id and c.event_id = e.event_id and c.id = e.class_id
      where i.organization_id = ${organizationId}
        and i.id in (${sql.join(
          invoiceIds.map((id) => sql`${id}::uuid`),
          sql`, `,
        )})
      order by e.created_at, e.id`),
  );
  for (const row of rows) {
    const list = map.get(row.invoice_id) ?? [];
    list.push({
      id: row.id,
      driverName: row.driver_name,
      className: row.class_name,
      startNumber: row.start_number,
      orgaCode: row.orga_code,
      acceptanceStatus: row.acceptance_status,
    });
    map.set(row.invoice_id, list);
  }
  return map;
}

export function mapReceivable(
  row: RawReceivable,
  entries: GroupEntry[],
  names: Map<string, string>,
  now = Date.now(),
): Receivable {
  const open = Math.max(row.total_cents - row.net, 0);
  const unpaid =
    (row.status === 'open' || row.status === 'partially_paid') && open > 0;
  const due = row.due_at ? new Date(row.due_at) : null;
  const overdueDays =
    unpaid && due && due.getTime() < now
      ? Math.max(1, Math.floor((now - due.getTime()) / 86_400_000))
      : null;
  const last: ReminderSummary | null = row.last_reminder_id
    ? {
        id: row.last_reminder_id,
        level: row.last_reminder_level!,
        mode: row.last_reminder_mode!,
        actor: actorLabel(names, row.last_reminder_actor!),
        createdAt: iso(row.last_reminder_at),
      }
    : null;
  return {
    invoiceId: row.id,
    eventId: row.event_id,
    paymentReference: row.payment_reference,
    status: row.status,
    payer: { name: row.payer_name, email: row.payer_email },
    entries,
    currency: row.currency,
    totalCents: row.total_cents,
    paidCents: row.net,
    openCents: open,
    dueAt: due ? due.toISOString() : null,
    overdueDays,
    methods: row.methods ?? [],
    lastReminder: last,
    reminderCount: row.reminder_count,
    checkoutPending: row.checkout_pending,
  };
}

export async function listReceivables(
  db: Reader,
  organizationId: string,
  eventId: string,
  query: ReceivableQuery,
  context: { activeMethods: ActiveMethods; payLinkAvailable: boolean },
): Promise<ReceivableList> {
  const where = conditions(organizationId, eventId, query);
  const rows = rowsOf<RawReceivable>(
    await db.execute(
      sql`${SELECT} where ${where} order by ${ORDER[query.sort]} limit ${query.limit} offset ${query.offset}`,
    ),
  );
  const [totals] = rowsOf<{
    total: number;
    open_cents: number;
    overdue_count: number;
  }>(
    await db.execute(sql`select count(*)::int as total,
      coalesce(sum(case when i.status in ('open','partially_paid') then greatest(i.total_cents - l.net, 0) else 0 end), 0)::int as open_cents,
      count(*) filter (where i.status in ('open','partially_paid') and i.total_cents > l.net and i.due_at < now())::int as overdue_count
      ${FROM} where ${where}`),
  );
  const entries = await loadGroupEntries(
    db,
    organizationId,
    rows.map((row) => row.id),
  );
  const names = await resolveActorNames(
    db,
    rows.flatMap((row) =>
      row.last_reminder_actor ? [row.last_reminder_actor] : [],
    ),
  );
  return {
    items: rows.map((row) =>
      mapReceivable(row, entries.get(row.id) ?? [], names),
    ),
    total: totals?.total ?? 0,
    limit: query.limit,
    offset: query.offset,
    summary: {
      openCents: totals?.open_cents ?? 0,
      overdueCount: totals?.overdue_count ?? 0,
    },
    activeMethods: context.activeMethods,
    payLinkAvailable: context.payLinkAvailable,
  };
}

export async function loadReceivable(
  db: Reader,
  organizationId: string,
  invoiceId: string,
): Promise<{ receivable: Receivable; eventId: string } | null> {
  const [row] = rowsOf<RawReceivable>(
    await db.execute(
      sql`${SELECT} where i.organization_id = ${organizationId} and i.id = ${invoiceId}`,
    ),
  );
  if (!row) return null;
  const entries = await loadGroupEntries(db, organizationId, [row.id]);
  const names = await resolveActorNames(
    db,
    row.last_reminder_actor ? [row.last_reminder_actor] : [],
  );
  return {
    receivable: mapReceivable(row, entries.get(row.id) ?? [], names),
    eventId: row.event_id,
  };
}

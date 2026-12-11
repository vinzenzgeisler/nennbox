import { sql } from 'drizzle-orm';
import type { PaymentMethodImpact, PaymentMethodKey } from '@nennbox/contracts';
import type { Database } from './database.js';
import { mergePaymentSettings } from './payment-settings.js';
import { rowsOf, type Reader } from './payments-area-common.js';
import { eventPaymentAudit } from './schema/billing.js';

/** Events in which participants already have invoices to pay (registration phase and after its close). */
const PAYING_STATUSES = sql`('open','closed','completed')`;

export type MethodChange =
  | {
      kind: 'event';
      eventId: string;
      /** New event override (the whole stored patch). */
      config: Record<string, unknown>;
    }
  | { kind: 'organization'; config: Record<string, unknown> }
  | { kind: 'recipient' };

export interface MethodChangePreview {
  /** Methods that were offered and no longer are. */
  removed: PaymentMethodKey[];
  /** Whether the bank account changes (always true for `recipient`). */
  accountChanged: boolean;
  impact: PaymentMethodImpact;
  eventIds: string[];
}

type Offered = { transfer: boolean; online: boolean; onsite: boolean };
const offered = (
  organizationConfig: unknown,
  eventConfig: unknown,
): Offered => {
  const merged = mergePaymentSettings(organizationConfig, eventConfig);
  return {
    transfer: merged.bankTransfer,
    online: merged.onlineEnabled,
    onsite: merged.onSite,
  };
};
const lost = (before: Offered, after: Offered): PaymentMethodKey[] =>
  (['transfer', 'online', 'onsite'] as const).filter(
    (method) => before[method] && !after[method],
  );

/**
 * What a change of payment methods or of the bank account means for people who still have
 * to pay: counted over the events in their paying phase that the change touches.
 */
export async function previewMethodChange(
  db: Reader,
  organizationId: string,
  change: MethodChange,
): Promise<MethodChangePreview> {
  const events = rowsOf<{
    id: string;
    config: unknown;
    org_config: unknown;
  }>(
    await db.execute(sql`select e.id, e.registration_form_config as config, o.registration_form_config as org_config
      from event e join organization o on o.id = e.organization_id
      where e.organization_id = ${organizationId} and (e.status in ${PAYING_STATUSES} or exists (select 1 from cash_session cs
          where cs.organization_id = e.organization_id and cs.event_id = e.id and cs.closed_at is null)
          or exists (select 1 from bank_statement_line bl
          where bl.organization_id = e.organization_id and bl.event_id = e.id and bl.status in ('open','booked')))
        ${change.kind === 'event' ? sql`and e.id = ${change.eventId}` : sql``}`),
  );
  const removed = new Set<PaymentMethodKey>();
  const touched: string[] = [];
  const onsiteRemoved: string[] = [];
  const transferRemoved: string[] = [];
  for (const event of events) {
    if (change.kind === 'recipient') {
      touched.push(event.id);
      continue;
    }
    const before = offered(event.org_config, event.config);
    const after =
      change.kind === 'event'
        ? offered(event.org_config, change.config)
        : offered(change.config, event.config);
    const gone = lost(before, after);
    if (gone.length) touched.push(event.id);
    if (gone.includes('onsite')) onsiteRemoved.push(event.id);
    if (gone.includes('transfer')) transferRemoved.push(event.id);
    for (const method of gone) removed.add(method);
  }
  const accountChanged = change.kind === 'recipient';
  const impact = touched.length
    ? await countOpenPayers(
        db,
        organizationId,
        touched,
        onsiteRemoved,
        transferRemoved,
      )
    : {
        openInvoices: 0,
        participants: 0,
        pendingCheckouts: 0,
        openCashSessions: 0,
        openBankLines: 0,
      };
  return {
    removed: [...removed],
    accountChanged,
    impact,
    eventIds: touched,
  };
}

async function countOpenPayers(
  db: Reader,
  organizationId: string,
  eventIds: readonly string[],
  onsiteRemoved: readonly string[],
  transferRemoved: readonly string[],
): Promise<PaymentMethodImpact> {
  const ids = sql.join(
    eventIds.map((id) => sql`${id}::uuid`),
    sql`, `,
  );
  const [cash] = onsiteRemoved.length
    ? rowsOf<{ count: number }>(
        await db.execute(sql`select count(*)::int as count from cash_session
        where organization_id = ${organizationId} and closed_at is null
          and event_id in (${sql.join(
            onsiteRemoved.map((id) => sql`${id}::uuid`),
            sql`, `,
          )})`),
      )
    : [];
  // Statement lines stay assignable after transfer is switched off, so they are part of the impact.
  const [bank] = transferRemoved.length
    ? rowsOf<{ count: number }>(
        await db.execute(sql`select count(*)::int as count from bank_statement_line b
        where b.organization_id = ${organizationId}
          and b.event_id in (${sql.join(
            transferRemoved.map((id) => sql`${id}::uuid`),
            sql`, `,
          )})
          and (b.status = 'open' or (b.status = 'booked' and exists (select 1 from invoice_payment r
            where r.organization_id = b.organization_id and r.reverses_payment_id = b.payment_id)))`),
      )
    : [];
  const [row] = rowsOf<{ invoices: number; payers: number; pending: number }>(
    await db.execute(sql`select count(*)::int as invoices,
        count(distinct coalesce(g.contact_email, g.id::text))::int as payers,
        (select count(*)::int from payment_checkout_session s join invoice si on si.organization_id = s.organization_id and si.id = s.invoice_id
          where s.organization_id = ${organizationId} and si.event_id in (${ids}) and s.status = 'checkout_pending'
            and (s.expires_at is null or s.expires_at > now())) as pending
      from invoice i join registration_group g on g.organization_id = i.organization_id and g.id = i.registration_group_id
      where i.organization_id = ${organizationId} and i.event_id in (${ids}) and i.status in ('open','partially_paid')
        and i.total_cents > coalesce((select sum(x.amount_cents) from invoice_payment x where x.organization_id = i.organization_id and x.invoice_id = i.id), 0)`),
  );
  return {
    openInvoices: row?.invoices ?? 0,
    participants: row?.payers ?? 0,
    pendingCheckouts: row?.pending ?? 0,
    openCashSessions: cash?.count ?? 0,
    openBankLines: bank?.count ?? 0,
  };
}

/** A change that takes something away from payers who are still to pay needs a confirmation. */
export const needsConfirmation = (preview: MethodChangePreview): boolean =>
  (preview.removed.length > 0 || preview.accountChanged) &&
  (preview.impact.openInvoices > 0 ||
    preview.impact.pendingCheckouts > 0 ||
    preview.impact.openCashSessions > 0 ||
    preview.impact.openBankLines > 0);

/** Records a confirmed change per touched event; returns the audit ids. */
export async function auditMethodChange(
  db: Database,
  organizationId: string,
  actor: string,
  preview: MethodChangePreview,
): Promise<string[]> {
  const ids: string[] = [];
  for (const eventId of preview.eventIds.length ? preview.eventIds : [null]) {
    const [row] = await db
      .insert(eventPaymentAudit)
      .values({
        organizationId,
        eventId,
        action: preview.accountChanged
          ? 'recipient_changed'
          : 'methods_changed',
        actor,
        details: {
          removed: preview.removed,
          impact: preview.impact,
        },
      })
      .returning({ id: eventPaymentAudit.id });
    if (row) ids.push(row.id);
  }
  return ids;
}

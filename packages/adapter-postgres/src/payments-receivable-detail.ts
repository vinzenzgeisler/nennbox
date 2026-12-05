import { sql } from 'drizzle-orm';
import type {
  ActiveMethods,
  LedgerMethod,
  LedgerRow,
  ReceivableDetail,
  ReminderSummary,
} from '@nennbox/contracts';
import {
  actorLabel,
  resolveActorNames,
  rowsOf,
  type Reader,
} from './payments-area-common.js';
import { iso, loadReceivable } from './payments-receivables.js';

export interface RawLedgerRow {
  id: string;
  occurred_at: Date;
  amount_cents: number;
  method: LedgerMethod;
  actor: string;
  reason: string;
  reverses_payment_id: string | null;
  provider_payment_id: string | null;
  is_correction: boolean;
  reversed_cents: number;
  reversal_rows: number;
}

/** Ledger rows of one invoice with what already reverses each receipt. */
export const LEDGER_COLUMNS = sql`p.id, p.occurred_at, p.amount_cents, p.method, p.actor, p.reason,
  p.reverses_payment_id, p.provider_payment_id,
  exists (select 1 from invoice_payment_audit_event a where a.organization_id = p.organization_id
    and a.payment_id = p.id and a.action = 'reversal') as is_correction,
  coalesce((select sum(-r.amount_cents) from invoice_payment r where r.organization_id = p.organization_id
    and r.reverses_payment_id = p.id), 0)::int as reversed_cents,
  (select count(*)::int from invoice_payment r where r.organization_id = p.organization_id
    and r.reverses_payment_id = p.id) as reversal_rows`;

export function ledgerKind(row: RawLedgerRow): LedgerRow['kind'] {
  return row.amount_cents > 0
    ? 'payment'
    : row.is_correction
      ? 'correction'
      : 'refund';
}

export function mapLedgerRow(
  row: RawLedgerRow,
  currency: string,
  names: Map<string, string>,
): LedgerRow {
  const kind = ledgerKind(row);
  const manualReceipt =
    kind === 'payment' &&
    row.method !== 'online' &&
    !row.provider_payment_id &&
    !row.reverses_payment_id;
  return {
    id: row.id,
    occurredAt: iso(row.occurred_at),
    kind,
    method: row.method,
    amountCents: row.amount_cents,
    currency,
    actor: actorLabel(names, row.actor),
    reason: row.reason,
    reversesPaymentId: row.reverses_payment_id,
    correctable: manualReceipt && row.reversal_rows === 0,
    refundableCents: manualReceipt
      ? Math.max(row.amount_cents - row.reversed_cents, 0)
      : 0,
  };
}

export async function loadReceivableDetail(
  db: Reader,
  organizationId: string,
  invoiceId: string,
  context: {
    activeMethods: ActiveMethods;
    payLinkAvailable: boolean;
    reminderLevels: number;
    canBook: boolean;
    canRefund: boolean;
  },
): Promise<ReceivableDetail | null> {
  const loaded = await loadReceivable(db, organizationId, invoiceId);
  if (!loaded) return null;
  const { receivable } = loaded;
  const rows = rowsOf<RawLedgerRow>(
    await db.execute(
      sql`select ${LEDGER_COLUMNS} from invoice_payment p where p.organization_id = ${organizationId} and p.invoice_id = ${invoiceId} order by p.occurred_at, p.id`,
    ),
  );
  const reminders = rowsOf<{
    id: string;
    level: number;
    mode: 'manual' | 'automatic';
    actor: string;
    created_at: Date;
  }>(
    await db.execute(sql`select id, level, mode, actor, created_at from invoice_reminder
      where organization_id = ${organizationId} and invoice_id = ${invoiceId} order by created_at desc, id`),
  );
  const [invoice] = rowsOf<{
    cancelled_at: Date | null;
    cancelled_reason: string | null;
  }>(
    await db.execute(
      sql`select cancelled_at, cancelled_reason from invoice where organization_id = ${organizationId} and id = ${invoiceId}`,
    ),
  );
  const [intent] = rowsOf<{ id: string; status: string }>(
    await db.execute(sql`select id, status from payment_refund_intent
      where organization_id = ${organizationId} and invoice_id = ${invoiceId} and status not in ('skipped','superseded')
      order by created_at desc limit 1`),
  );
  const online = rowsOf<{ provider_payment_id: string; refundable: number }>(
    await db.execute(sql`select provider_payment_id, sum(amount_cents)::int as refundable from invoice_payment
      where organization_id = ${organizationId} and invoice_id = ${invoiceId} and provider_payment_id is not null
      group by provider_payment_id having sum(amount_cents) > 0`),
  );
  const names = await resolveActorNames(db, [
    ...rows.map((row) => row.actor),
    ...reminders.map((reminder) => reminder.actor),
  ]);
  const summaries: ReminderSummary[] = reminders.map((reminder) => ({
    id: reminder.id,
    level: reminder.level,
    mode: reminder.mode,
    actor: actorLabel(names, reminder.actor),
    createdAt: iso(reminder.created_at),
  }));
  const maxLevel = Math.max(0, ...reminders.map((reminder) => reminder.level));
  const unpaid =
    (receivable.status === 'open' || receivable.status === 'partially_paid') &&
    receivable.openCents > 0;
  return {
    receivable,
    ledger: rows.map((row) => mapLedgerRow(row, receivable.currency, names)),
    reminders: summaries,
    nextReminderLevel: unpaid
      ? Math.min(maxLevel + 1, context.reminderLevels)
      : null,
    cancelledAt: invoice?.cancelled_at ? iso(invoice.cancelled_at) : null,
    cancelledReason: invoice?.cancelled_reason ?? null,
    refundIntent: intent ? { id: intent.id, status: intent.status } : null,
    onlineRefundable: online.map((row) => ({
      providerPaymentId: row.provider_payment_id,
      refundableCents: row.refundable,
    })),
    activeMethods: context.activeMethods,
    payLinkAvailable: context.payLinkAvailable,
    canBook: context.canBook && receivable.status !== 'cancelled',
    canRefund: context.canRefund,
  };
}

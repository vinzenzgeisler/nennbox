import { sql } from 'drizzle-orm';
import type { BankActionResult, RequestContext } from '@nennbox/core';
import type { Database, TransactionDatabase } from './database.js';
import { recordPaymentInTransaction } from './billing-payments.js';
import { rowsOf } from './payments-area-common.js';

interface LockedLine {
  status: string;
  amount_cents: number;
  currency: string;
  booking_date: string;
  line_hash: string;
}

const germanDate = (iso: string) => iso.split('-').reverse().join('.');

/**
 * Lock order is event (share) → statement line → invoice, the same direction as the cash
 * station, so a booking can never deadlock with archival, closing or a cashier.
 */
async function lockLine(
  tx: TransactionDatabase,
  ctx: RequestContext,
  eventId: string,
  lineId: string,
): Promise<LockedLine | null> {
  const [event] = rowsOf(
    await tx.execute(sql`select 1 from event where organization_id = ${ctx.organizationId}
      and id = ${eventId} for share`),
  );
  if (!event) return null;
  const [line] = rowsOf<LockedLine>(
    await tx.execute(sql`select status, amount_cents, currency, booking_date::text as booking_date, line_hash
      from bank_statement_line where organization_id = ${ctx.organizationId}
      and event_id = ${eventId} and id = ${lineId} for update`),
  );
  return line ?? null;
}

const audit = (
  tx: TransactionDatabase,
  ctx: RequestContext,
  eventId: string,
  action: string,
  actor: string,
  details: Record<string, unknown>,
) =>
  tx.execute(sql`insert into event_payment_audit (organization_id, event_id, action, actor, details)
    values (${ctx.organizationId}, ${eventId}, ${action}, ${actor}, ${JSON.stringify(details)}::jsonb)`);

const needWrite = (ctx: RequestContext) => {
  if (!ctx.permissions.has('payment:write')) throw new Error('Forbidden');
};

/** Books one open line on one invoice, only after an explicit confirmation. */
export async function confirmBankLine(
  db: Database,
  ctx: RequestContext,
  eventId: string,
  lineId: string,
  input: { invoiceId: string; actor: string },
): Promise<BankActionResult> {
  needWrite(ctx);
  const org = ctx.organizationId;
  return db.transaction(async (tx): Promise<BankActionResult> => {
    const line = await lockLine(tx, ctx, eventId, lineId);
    if (!line) return { ok: false, reason: 'not_found' };
    if (line.status !== 'open')
      return { ok: false, reason: 'already_resolved' };
    // The same bank line imported into another event must not be booked twice.
    await tx.execute(
      sql`select pg_advisory_xact_lock(hashtextextended(${`bank-line${org}${line.line_hash}`}, 0))`,
    );
    const [elsewhere] = rowsOf(
      await tx.execute(sql`select 1 from bank_statement_line where organization_id = ${org}
        and line_hash = ${line.line_hash} and id <> ${lineId} and status = 'booked'`),
    );
    if (elsewhere) return { ok: false, reason: 'already_booked_elsewhere' };
    const [invoice] = rowsOf<{
      total_cents: number;
      status: string;
      currency: string;
    }>(
      await tx.execute(sql`select total_cents, status, currency from invoice
        where organization_id = ${org} and event_id = ${eventId} and id = ${input.invoiceId} for update`),
    );
    if (!invoice) return { ok: false, reason: 'not_found' };
    if (invoice.status === 'cancelled')
      return { ok: false, reason: 'invoice_closed' };
    if (invoice.currency !== line.currency)
      return { ok: false, reason: 'currency_mismatch' };
    const [received] = rowsOf<{ net: number }>(
      await tx.execute(sql`select coalesce(sum(amount_cents), 0)::int as net from invoice_payment
        where organization_id = ${org} and invoice_id = ${input.invoiceId}`),
    );
    const open = invoice.total_cents - (received?.net ?? 0);
    if (open <= 0) return { ok: false, reason: 'invoice_closed' };
    if (line.amount_cents > open) return { ok: false, reason: 'exceeds_open' };
    const payment = await recordPaymentInTransaction(
      tx,
      ctx,
      input.invoiceId,
      line.amount_cents,
      input.actor,
      `Kontoauszug-Abgleich vom ${germanDate(line.booking_date)}`,
      { method: 'transfer', receivedOn: line.booking_date },
    );
    if (!payment) return { ok: false, reason: 'invoice_closed' };
    await tx.execute(sql`update bank_statement_line set status = 'booked', payment_id = ${payment.id},
      resolved_by = ${input.actor}, resolved_at = clock_timestamp()
      where organization_id = ${org} and id = ${lineId}`);
    await audit(tx, ctx, eventId, 'bank_line_booked', input.actor, {
      lineId,
      paymentId: payment.id,
      invoiceId: input.invoiceId,
      amountCents: line.amount_cents,
    });
    return { ok: true, paymentId: payment.id };
  });
}

export async function ignoreBankLine(
  db: Database,
  ctx: RequestContext,
  eventId: string,
  lineId: string,
  input: { reason: string; actor: string },
): Promise<BankActionResult> {
  needWrite(ctx);
  return db.transaction(async (tx): Promise<BankActionResult> => {
    const line = await lockLine(tx, ctx, eventId, lineId);
    if (!line) return { ok: false, reason: 'not_found' };
    if (line.status !== 'open')
      return { ok: false, reason: 'already_resolved' };
    await tx.execute(sql`update bank_statement_line set status = 'ignored', ignore_reason = ${input.reason},
      resolved_by = ${input.actor}, resolved_at = clock_timestamp()
      where organization_id = ${ctx.organizationId} and id = ${lineId}`);
    await audit(tx, ctx, eventId, 'bank_line_ignored', input.actor, { lineId });
    return { ok: true };
  });
}

export async function reopenBankLine(
  db: Database,
  ctx: RequestContext,
  eventId: string,
  lineId: string,
  actor: string,
): Promise<BankActionResult> {
  needWrite(ctx);
  return db.transaction(async (tx): Promise<BankActionResult> => {
    const line = await lockLine(tx, ctx, eventId, lineId);
    if (!line) return { ok: false, reason: 'not_found' };
    if (line.status !== 'ignored')
      return { ok: false, reason: 'already_resolved' };
    await tx.execute(sql`update bank_statement_line set status = 'open', ignore_reason = null,
      resolved_by = null, resolved_at = null
      where organization_id = ${ctx.organizationId} and id = ${lineId}`);
    await audit(tx, ctx, eventId, 'bank_line_reopened', actor, { lineId });
    return { ok: true };
  });
}

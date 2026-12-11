import { enableArchiveSystemOp } from './archive-system-op.js';
import { sql } from 'drizzle-orm';
import type { TransactionDatabase, Database } from './database.js';

/** Scrub operational annotations; payer proof was captured atomically at invoice issuance. */
export async function retainAccountingIdentity(
  tx: TransactionDatabase,
  org: string,
  event: string,
) {
  await tx.execute(sql`update cash_session set actor = 'retention:' || id::text, label = '[erased]'
    where organization_id = ${org} and event_id = ${event}`);
  await tx.execute(sql`update event_payment_audit set actor = 'retention'
    where organization_id = ${org} and event_id = ${event} and action in ('cash_session_opened','cash_session_closed')`);
  const invoices = sql`select id from invoice where organization_id = ${org} and event_id = ${event}`;
  await tx.execute(sql`update invoice_payment set actor = 'retention',reason = '[erased]'
    where organization_id = ${org} and invoice_id in (${invoices})`);
  await tx.execute(sql`update invoice_payment_audit_event set actor = 'retention',reason = '[erased]'
    where organization_id = ${org} and payment_id in
      (select id from invoice_payment where organization_id = ${org} and invoice_id in (${invoices}))`);
  await tx.execute(sql`update payment_refund_reservation set actor = 'retention',reason = '[erased]',
    resolved_by = case when resolved_by is null then null else 'retention' end,
    resolved_reason = case when resolved_reason is null then null else '[erased]' end,last_error = null
    where organization_id = ${org} and invoice_id in (${invoices})`);
  await tx.execute(sql`update payment_refund_intent set failure = null
    where organization_id = ${org} and invoice_id in (${invoices})`);
}

/** Legal identity/correspondence expiry is independent of participant-phase discovery. */
export async function expireLegalPersonalData(db: Database, org: string) {
  await db.transaction(async (tx) => {
    await enableArchiveSystemOp(tx);
    await tx.execute(sql`update cash_session set actor = 'retention:' || id::text, label = '[erased]'
      where organization_id = ${org} and ((date_trunc('year',opened_at at time zone 'UTC') + interval '11 years') at time zone 'UTC') <= now()`);
    await tx.execute(sql`update event_payment_audit set actor = 'retention'
      where organization_id = ${org} and action in ('cash_session_opened','cash_session_closed')
      and ((date_trunc('year',created_at at time zone 'UTC') + interval '11 years') at time zone 'UTC') <= now()`);
    // Use invoice year, not snapshot existence or the worker's participant phase.
    // January 1 of year + 11 ends ten full following calendar years (UTC).
    const expired = sql`select id from invoice where organization_id = ${org}
      and ((date_trunc('year',created_at at time zone 'UTC')
        + interval '11 years') at time zone 'UTC') <= now()`;
    // Provider bridges are identifiable, not anonymous ledger facts. Delete their
    // operational envelopes; retain amounts/statuses only in the invoice ledger.
    for (const table of [
      'payment_checkout_session',
      'payment_provider_event',
      'payment_refund_reservation',
      'payment_refund_intent',
    ]) {
      await tx.execute(sql`delete from ${sql.identifier(table)}
        where organization_id = ${org} and invoice_id in (${expired})`);
    }
    await tx.execute(sql`update invoice_payment set provider_payment_id = null,
      provider_refund_id = null, actor = 'retention', reason = '[erased]'
      where organization_id = ${org} and invoice_id in (${expired})`);
    await tx.execute(sql`update invoice_payment_audit_event set actor = 'retention', reason = '[erased]'
      where organization_id = ${org} and payment_id in
        (select id from invoice_payment where organization_id = ${org} and invoice_id in (${expired}))`);
    // The original reference can be supplied to a provider/bank to find a payer.
    // A row-local replacement preserves NOT NULL/unique constraints without that bridge.
    await tx.execute(sql`update invoice set payment_reference = 'retention:' || id::text
      where organization_id = ${org} and id in (${expired})
        and payment_reference <> 'retention:' || id::text`);
    await tx.execute(sql`delete from retention_accounting_identity
      where organization_id = ${org} and retain_until <= now()`);
    await tx.execute(sql`delete from event_retention_correspondence
      where organization_id = ${org} and retain_until <= now()`);
  });
}

import { sql } from 'drizzle-orm';
import type { TransactionDatabase, Database } from './database.js';

/** Keep only the payer identity required to substantiate an accounting record. */
export async function retainAccountingIdentity(
  tx: TransactionDatabase,
  org: string,
  event: string,
) {
  await tx.execute(sql`
    insert into retention_accounting_identity (organization_id,invoice_id,name,street,postal_code,city,retain_until)
    select i.organization_id,i.id,p.first_name || ' ' || p.last_name,g.street,g.postal_code,g.city,
      date_trunc('year',i.created_at at time zone 'UTC') at time zone 'UTC' + interval '11 years'
    from invoice i
    join registration_group g on g.organization_id = i.organization_id and g.id = i.registration_group_id
    join person p on p.organization_id = g.organization_id and p.id = g.person_id
    where i.organization_id = ${org} and i.event_id = ${event}
      and i.created_at >= date_trunc('year',now() at time zone 'UTC') at time zone 'UTC' - interval '10 years'
    on conflict do nothing
  `);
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
  await db.execute(
    sql`delete from retention_accounting_identity where organization_id = ${org} and retain_until <= now()`,
  );
  await db.execute(
    sql`delete from event_retention_correspondence where organization_id = ${org} and retain_until <= now()`,
  );
}

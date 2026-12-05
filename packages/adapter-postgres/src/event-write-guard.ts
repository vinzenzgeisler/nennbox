import { and, eq, sql } from 'drizzle-orm';
import {
  assertEventWritable,
  type EventMutationTarget,
  type EventStatus,
} from '@nennbox/core';
import type { Database } from './database.js';
import { invoices } from './schema/billing.js';
import { events } from './schema/organization.js';

type Reader = Pick<Database, 'select'>;

/** Acquire before entry/group/identity locks and hold until the mutation commits. */
export async function lockWritableEvent(
  db: Reader,
  organizationId: string,
  eventId: string,
) {
  const [event] = await db
    .select({ status: events.status })
    .from(events)
    .where(
      and(eq(events.organizationId, organizationId), eq(events.id, eventId)),
    )
    .for('share')
    .limit(1);
  if (event) assertEventWritable(event as { status: EventStatus });
  return Boolean(event);
}

/** No caller-supplied SQL identifiers; all joins are scoped to the verified tenant. */
export async function getMutationEvent(
  db: Database,
  organizationId: string,
  target: EventMutationTarget,
) {
  if (
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
      target.id,
    )
  )
    return null;
  const sources: Record<EventMutationTarget['kind'], ReturnType<typeof sql>> = {
    event: sql`select id as event_id from event where organization_id = ${organizationId} and id = ${target.id}`,
    entry: sql`select event_id from entry where organization_id = ${organizationId} and id = ${target.id}`,
    invoice: sql`select event_id from invoice where organization_id = ${organizationId} and id = ${target.id}`,
    payment: sql`select i.event_id from invoice_payment p join invoice i on i.organization_id = p.organization_id and i.id = p.invoice_id where p.organization_id = ${organizationId} and p.id = ${target.id}`,
    change: sql`select event_id from entry_change_request where organization_id = ${organizationId} and id = ${target.id}`,
    campaign: sql`select event_id from message_campaign where organization_id = ${organizationId} and id = ${target.id}`,
  };
  const result = await db.execute(
    sql`select status from event where organization_id = ${organizationId} and id in (${sources[target.kind]})`,
  );
  return (result.rows[0] as { status: EventStatus } | undefined) ?? null;
}

/** Invoice writers acquire the event lock before the invoice lock. */
export async function lockWritableInvoiceEvent(
  db: Reader,
  organizationId: string,
  invoiceId: string,
) {
  const [invoice] = await db
    .select({ eventId: invoices.eventId })
    .from(invoices)
    .where(
      and(
        eq(invoices.organizationId, organizationId),
        eq(invoices.id, invoiceId),
      ),
    )
    .limit(1);
  return invoice
    ? lockWritableEvent(db, organizationId, invoice.eventId)
    : false;
}

import { and, eq, sql } from 'drizzle-orm';
import {
  assertEventWritable,
  type EventMutationTarget,
  type EventStatus,
} from '@nennbox/core';
import type { Database } from '../database.js';
import { invoices } from '../schema/billing.js';
import { entries, registrationGroups } from '../schema/entries.js';
import { events } from '../schema/organization.js';

type Reader = Pick<Database, 'select'>;

/**
 * LOCK ORDER (one order everywhere): event row (FOR SHARE, via this module) FIRST,
 * then entry / registration group / invoice / identity rows. Retention takes the
 * event (FOR NO KEY UPDATE) first as well, so no writer can invert it. Never hold
 * the event lock across external (provider) I/O.
 */
export async function lockEventShared(
  db: Reader,
  organizationId: string,
  eventId: string,
): Promise<'writable' | 'archived' | 'missing'> {
  const [event] = await db
    .select({ status: events.status })
    .from(events)
    .where(
      and(eq(events.organizationId, organizationId), eq(events.id, eventId)),
    )
    .for('share')
    .limit(1);
  if (!event) return 'missing';
  return event.status === 'archived' ? 'archived' : 'writable';
}

/** True for the database archive guard (SQLSTATE 55000), however the driver wraps it. */
export function isArchiveReadOnlyError(error: unknown): boolean {
  const code = (e: unknown) => (e as { code?: string } | null)?.code;
  return (
    code(error) === '55000' ||
    code((error as { cause?: unknown } | null)?.cause) === '55000'
  );
}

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

/** Entry-keyed writers: event (share) first, then invoice/entry rows. Plain lookup, no row lock. */
export async function lockWritableEventOfEntry(
  db: Reader,
  organizationId: string,
  entryId: string,
) {
  const [entry] = await db
    .select({ eventId: entries.eventId })
    .from(entries)
    .where(
      and(eq(entries.organizationId, organizationId), eq(entries.id, entryId)),
    )
    .limit(1);
  return entry ? lockWritableEvent(db, organizationId, entry.eventId) : false;
}

/** Group-keyed writers: event (share) first, then group/entry rows. */
export async function lockWritableEventOfGroup(
  db: Reader,
  organizationId: string,
  groupId: string,
) {
  const [group] = await db
    .select({ eventId: registrationGroups.eventId })
    .from(registrationGroups)
    .where(
      and(
        eq(registrationGroups.organizationId, organizationId),
        eq(registrationGroups.id, groupId),
      ),
    )
    .limit(1);
  return group ? lockWritableEvent(db, organizationId, group.eventId) : false;
}

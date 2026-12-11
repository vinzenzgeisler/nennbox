import type { EventStatus } from '@nennbox/core';
import { and, eq, sql } from 'drizzle-orm';
import { events } from './schema/organization.js';
import { eventLifecycleAudit } from './schema/event-lifecycle-audit.js';
import type { Database } from './database.js';

/** Public writes enforce the cutoff immediately; admin reads materialize the status. */
export async function closeExpiredRegistration(
  db: Database,
  organization: string,
) {
  const now = new Date();
  await db
    .update(events)
    .set({
      status: 'closed',
      closedAt: sql`${events.registrationClosesAt}`,
      updatedAt: now,
    })
    .where(
      and(
        eq(events.organizationId, organization),
        eq(events.status, 'open'),
        sql`${events.registrationClosesAt} <= ${now}`,
      ),
    );
}

/** Lock first so the cutoff is evaluated after any wait, even for an unchanged row. */
export async function transitionPersistedEvent(
  db: Database,
  organization: string,
  eventId: string,
  from: EventStatus,
  status: EventStatus,
  now: Date,
  actor: string,
) {
  return db.transaction(async (tx) => {
    const scope = and(
      eq(events.organizationId, organization),
      eq(events.id, eventId),
    );
    await tx.select({ id: events.id }).from(events).where(scope).for('update');
    // The event lock fences cash.open/book/close (FOR SHARE), so no session
    // can open between this check and the archive write.
    if (status === 'archived') {
      const open = await tx.execute(sql`select 1 from cash_session
        where organization_id = ${organization} and event_id = ${eventId}
          and closed_at is null limit 1`);
      if (open.rows.length)
        throw new Error(
          'Invalid event transition: Bitte zuerst alle offenen Kassensitzungen abschließen.',
        );
    }
    const timeField =
      status === 'open'
        ? { openedAt: now, closedAt: null }
        : status === 'closed'
          ? { closedAt: now }
          : status === 'archived'
            ? { archivedAt: now }
            : {};
    const [row] = await tx
      .update(events)
      .set({ status, ...timeField, updatedAt: now })
      .where(
        and(
          scope,
          eq(events.status, from),
          status === 'completed'
            ? sql`${events.endsOn} < (clock_timestamp() at time zone 'UTC')::date`
            : status === 'open'
              ? sql`(${events.registrationClosesAt} is null or ${events.registrationClosesAt} > clock_timestamp())`
              : undefined,
        ),
      )
      .returning();
    if (row)
      await tx.insert(eventLifecycleAudit).values({
        organizationId: organization,
        eventId,
        action: status,
        actor,
        details: { from },
      });
    return row ?? null;
  });
}

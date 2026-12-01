import type { EventStatus } from '@nennbox/core';
import { and, eq, sql } from 'drizzle-orm';
import { events } from './schema/organization.js';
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
) {
  return db.transaction(async (tx) => {
    const scope = and(
      eq(events.organizationId, organization),
      eq(events.id, eventId),
    );
    await tx.select({ id: events.id }).from(events).where(scope).for('update');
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
          status === 'open'
            ? sql`(${events.registrationClosesAt} is null or ${events.registrationClosesAt} > clock_timestamp())`
            : undefined,
        ),
      )
      .returning();
    return row ?? null;
  });
}

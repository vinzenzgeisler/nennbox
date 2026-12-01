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

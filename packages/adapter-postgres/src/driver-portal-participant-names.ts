import { and, eq, isNull } from 'drizzle-orm';
import type { Database } from './database.js';
import { entries } from './schema/entries.js';
import { entryPassengers } from './schema/passengers.js';

/** Group-wide validation needs names only, never passenger contact or health data. */
export async function loadPortalPassengerNames(
  db: Database,
  organizationId: string,
  groupId: string,
) {
  return db
    .select({
      firstName: entryPassengers.firstName,
      lastName: entryPassengers.lastName,
    })
    .from(entries)
    .innerJoin(
      entryPassengers,
      and(
        eq(entryPassengers.organizationId, entries.organizationId),
        eq(entryPassengers.entryId, entries.id),
      ),
    )
    .where(
      and(
        eq(entries.organizationId, organizationId),
        eq(entries.registrationGroupId, groupId),
        isNull(entries.deletedAt),
      ),
    );
}

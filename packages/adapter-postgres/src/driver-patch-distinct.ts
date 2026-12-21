import { and, eq, sql } from 'drizzle-orm';
import {
  validateDistinctParticipants,
  type EntryDriverPatch,
} from '@nennbox/core';
import type { Database } from './database.js';
import { entries } from './schema/entries.js';
import { entryPassengers } from './schema/passengers.js';

/** Caller holds the group's write lock; shared contact data affects every live start. */
export async function driverPatchMergesParticipants(
  db: Pick<Database, 'select'>,
  organizationId: string,
  groupId: string,
  driver: { firstName: string; lastName: string },
  contact: {
    phone: string | null;
    emergencyContactName: string | null;
    emergencyContactPhone: string | null;
  },
  patch: EntryDriverPatch,
): Promise<boolean> {
  if (
    ![
      'firstName',
      'lastName',
      'phone',
      'emergencyContactName',
      'emergencyContactPhone',
    ].some((key) => key in patch)
  )
    return false;
  const passengers = await db
    .select({
      firstName: entryPassengers.firstName,
      lastName: entryPassengers.lastName,
      emergencyContactName: entryPassengers.emergencyContactName,
      emergencyContactPhone: entryPassengers.emergencyContactPhone,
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
        sql`${entries.deletedAt} is null`,
      ),
    );
  const prospective = { ...driver, ...contact, ...patch };
  return (passengers.length ? passengers : [null]).some(
    (passenger) =>
      validateDistinctParticipants({
        driver: prospective,
        emergencyContact: {
          name: prospective.emergencyContactName,
          phone: prospective.emergencyContactPhone,
        },
        passenger,
      }).length > 0 ||
      (passenger &&
        validateDistinctParticipants({
          driver: prospective,
          emergencyContact: {
            name: passenger.emergencyContactName,
            phone: passenger.emergencyContactPhone,
          },
          passenger,
        }).length > 0),
  );
}

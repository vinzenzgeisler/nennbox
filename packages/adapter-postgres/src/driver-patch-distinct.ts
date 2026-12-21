import { and, eq, sql } from 'drizzle-orm';
import {
  validateDistinctParticipants,
  type EntryDriverPatch,
  type DistinctParticipantViolation,
} from '@nennbox/core';
import type { Database } from './database.js';
import { entries } from './schema/entries.js';
import { entryPassengers } from './schema/passengers.js';

/** Caller holds the group's write lock; shared contact data affects every live start. */
export async function driverPatchParticipantViolations(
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
): Promise<DistinctParticipantViolation[]> {
  if (
    ![
      'firstName',
      'lastName',
      'phone',
      'emergencyContactName',
      'emergencyContactPhone',
    ].some((key) => key in patch)
  )
    return [];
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
  return [
    ...new Set(
      (passengers.length ? passengers : [null]).flatMap((passenger) => [
        ...validateDistinctParticipants({
          driver: prospective,
          emergencyContact: {
            name: prospective.emergencyContactName,
            phone: prospective.emergencyContactPhone,
          },
          passenger,
        }),
        ...(passenger
          ? validateDistinctParticipants({
              driver: prospective,
              emergencyContact: {
                name: passenger.emergencyContactName,
                phone: passenger.emergencyContactPhone,
              },
              passenger,
            })
          : []),
      ]),
    ),
  ];
}

export async function driverPatchMergesParticipants(
  ...args: Parameters<typeof driverPatchParticipantViolations>
): Promise<boolean> {
  return (await driverPatchParticipantViolations(...args)).length > 0;
}

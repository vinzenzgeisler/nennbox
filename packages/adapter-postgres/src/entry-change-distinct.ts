import { and, eq } from 'drizzle-orm';
import {
  validateDistinctParticipants,
  type ChangeRightKey,
  type ChangeSource,
  type ChangeValue,
} from '@nennbox/core';
import type { Database } from './database.js';
import { entryPassengers } from './schema/passengers.js';

/** Recheck the prospective record against current participants before accepting a request. */
export async function changeWouldMergeParticipants(
  db: Pick<Database, 'select'>,
  organizationId: string,
  entryId: string,
  key: ChangeRightKey,
  newValue: ChangeValue,
  source: ChangeSource,
): Promise<boolean> {
  if (
    key !== 'firstName' &&
    key !== 'lastName' &&
    key !== 'phone' &&
    key !== 'emergencyContact'
  )
    return false;
  const [passenger] = await db
    .select({
      firstName: entryPassengers.firstName,
      lastName: entryPassengers.lastName,
    })
    .from(entryPassengers)
    .where(
      and(
        eq(entryPassengers.organizationId, organizationId),
        eq(entryPassengers.entryId, entryId),
      ),
    )
    .limit(1);
  const prospective = {
    firstName: source.firstName,
    lastName: source.lastName,
    phone: source.phone,
    emergencyContactName: source.emergencyContactName,
    emergencyContactPhone: source.emergencyContactPhone,
  };
  if (key === 'emergencyContact') {
    const contact = newValue as {
      name: string | null;
      phone: string | null;
    } | null;
    prospective.emergencyContactName = contact?.name ?? null;
    prospective.emergencyContactPhone = contact?.phone ?? null;
  } else {
    // The request is parsed when filed; only its own old field is checked for
    // staleness elsewhere, so compare against the other participants now.
    prospective[key] = newValue as string;
  }
  return (
    validateDistinctParticipants({
      driver: prospective,
      emergencyContact: {
        name: prospective.emergencyContactName,
        phone: prospective.emergencyContactPhone,
      },
      passenger: passenger ?? null,
    }).length > 0
  );
}

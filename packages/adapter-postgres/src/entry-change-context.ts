import { and, eq, sql } from 'drizzle-orm';
import {
  resolveFieldChangeRights,
  resolveRegistrationFieldStates,
  type ChangeRightKey,
  type ChangeSource,
  type RegistrationFieldStates,
  type FieldChangeRight,
} from '@nennbox/core';
import type { Database } from './database.js';
import {
  entries,
  people,
  registrationGroups,
  vehicles,
} from './schema/entries.js';
import { events, organizations } from './schema/organization.js';

type Reader = Pick<Database, 'select'>;

/** Change rights and field states of one event, resolved organization → event. */
export async function loadEventChangePolicy(
  db: Reader,
  organizationId: string,
  eventId: string,
): Promise<{
  rights: Record<ChangeRightKey, FieldChangeRight>;
  states: RegistrationFieldStates;
}> {
  const [row] = await db
    .select({
      eventConfig: events.registrationFormConfig,
      organizationConfig: organizations.registrationFormConfig,
    })
    .from(events)
    .innerJoin(organizations, eq(organizations.id, events.organizationId))
    .where(
      and(eq(events.organizationId, organizationId), eq(events.id, eventId)),
    )
    .limit(1);
  return {
    rights: resolveFieldChangeRights(row?.organizationConfig, row?.eventConfig),
    states: resolveRegistrationFieldStates(
      row?.organizationConfig,
      row?.eventConfig,
    ),
  };
}

/** The stored values behind one entry, flat; null when the entry is gone or not in the organization. */
export async function loadChangeSource(
  db: Reader,
  organizationId: string,
  entryId: string,
): Promise<ChangeSource | null> {
  const [row] = await db
    .select({
      firstName: people.firstName,
      lastName: people.lastName,
      dateOfBirth: people.dateOfBirth,
      country: people.country,
      phone: registrationGroups.phone,
      street: registrationGroups.street,
      postalCode: registrationGroups.postalCode,
      city: registrationGroups.city,
      emergencyContactName: registrationGroups.emergencyContactName,
      emergencyContactPhone: registrationGroups.emergencyContactPhone,
      licenseNumber: registrationGroups.licenseNumber,
      bloodGroup: registrationGroups.bloodGroup,
      make: vehicles.make,
      model: vehicles.model,
      year: vehicles.year,
      displacementCc: vehicles.displacementCc,
      cylinders: vehicles.cylinders,
      transponderNumber: vehicles.transponderNumber,
      vehiclePassNumber: vehicles.vehiclePassNumber,
      ownerName: vehicles.ownerName,
      history: vehicles.history,
    })
    .from(entries)
    .innerJoin(
      people,
      and(
        eq(people.organizationId, entries.organizationId),
        eq(people.id, entries.driverPersonId),
      ),
    )
    .innerJoin(
      registrationGroups,
      and(
        eq(registrationGroups.organizationId, entries.organizationId),
        eq(registrationGroups.id, entries.registrationGroupId),
      ),
    )
    .innerJoin(
      vehicles,
      and(
        eq(vehicles.organizationId, entries.organizationId),
        eq(vehicles.id, entries.vehicleId),
      ),
    )
    .where(
      and(
        eq(entries.organizationId, organizationId),
        eq(entries.id, entryId),
        sql`${entries.deletedAt} is null`,
      ),
    )
    .limit(1);
  return row ?? null;
}

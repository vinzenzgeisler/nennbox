import { lockWritableEvent } from './guards/event-write-guard.js';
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
import { consentEvidence } from './schema/forms.js';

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
  lock = false,
): Promise<ChangeSource | null> {
  const query = db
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
  const [row] = await (lock ? query.for('no key update') : query);
  return row ?? null;
}

/** Which form-field state decides whether a change key is asked at all (keys without one are always on). */
export const changeStateKeys = {
  dateOfBirth: 'dateOfBirth',
  country: 'country',
  phone: 'phone',
  street: 'street',
  postalCode: 'postalCode',
  city: 'city',
  emergencyContact: 'emergencyContact',
  licenseNumber: 'licenseNumber',
  bloodGroup: 'bloodGroup',
  make: 'make',
  model: 'model',
  year: 'year',
  displacement: 'displacement',
  cylinders: 'cylinders',
  transponderNumber: 'transponderNumber',
  vehiclePassNumber: 'vehiclePassNumber',
  owner: 'owner',
  history: 'history',
} as const;

/** Health data is kept only for registrations that accepted the "health" consent text. */
export async function hasHealthConsent(
  db: Reader,
  organizationId: string,
  groupId: string,
) {
  const [row] = await db
    .select({ id: consentEvidence.id })
    .from(consentEvidence)
    .where(
      and(
        eq(consentEvidence.organizationId, organizationId),
        eq(consentEvidence.registrationGroupId, groupId),
        eq(consentEvidence.textKey, 'health'),
      ),
    )
    .limit(1);
  return Boolean(row);
}

/** Lock entry then group; non-key locks permit sibling audit FKs during group erasure. */
export async function lockChangeSource(
  db: Reader,
  organizationId: string,
  entryId: string,
) {
  const [target] = await db
    .select({ eventId: entries.eventId })
    .from(entries)
    .where(
      and(eq(entries.organizationId, organizationId), eq(entries.id, entryId)),
    )
    .limit(1);
  if (!target || !(await lockWritableEvent(db, organizationId, target.eventId)))
    return null;
  const [entry] = await db
    .select({ groupId: entries.registrationGroupId })
    .from(entries)
    .where(
      and(
        eq(entries.organizationId, organizationId),
        eq(entries.id, entryId),
        sql`${entries.deletedAt} is null`,
      ),
    )
    .for('no key update')
    .limit(1);
  if (!entry) return null;
  await db
    .select({ id: registrationGroups.id })
    .from(registrationGroups)
    .where(
      and(
        eq(registrationGroups.organizationId, organizationId),
        eq(registrationGroups.id, entry.groupId),
      ),
    )
    .for('update');
  const source = await loadChangeSource(db, organizationId, entryId, true);
  return source ? { groupId: entry.groupId, source } : null;
}

import type { Database } from './database.js';
import type { RequestContext } from '@nennbox/core';
import {
  people,
  vehicles,
  registrationGroups,
  entries,
} from './schema/entries.js';
import { organizations, events, eventClasses } from './schema/organization.js';
import { eq, and, inArray } from 'drizzle-orm';
import {
  effectivePassengerMode,
  registrationFeatureEnabled,
  type PassengerMode,
} from '@nennbox/core';
import { registrationFormUploads } from './schema/forms.js';
import { sql } from 'drizzle-orm';
import { loadConsentEvidence } from './entry-admin-consents.js';
import { loadDriverContexts } from './entry-admin-driver-context.js';
import { loadInvoiceSummaries } from './entry-admin-invoice.js';
import { loadEntryAdminHistory } from './entry-admin-history.js';
import { loadChallengeHistory } from './participants/access/participant-challenge-history.js';
import { loadPassengerDetails } from './passenger-detail.js';
import { customAnswersFor } from './entry-admin-custom-answers.js';

export async function attachAdminEntryDetails(
  db: Pick<Database, 'select'>,
  ctx: RequestContext,
  items: readonly import('@nennbox/core').Entry[],
): Promise<import('@nennbox/core').Entry[]> {
  if (!items.length) return [];
  const ids = items.map((item) => item.id);
  const groupIds = [...new Set(items.map((item) => item.registrationGroupId))];
  const groupRows = await db
    .select({
      id: registrationGroups.id,
      eventId: registrationGroups.eventId,
      customAnswers: registrationGroups.customAnswers,
      eventConfig: events.registrationFormConfig,
      organizationConfig: organizations.registrationFormConfig,
      locale: organizations.locale,
    })
    .from(registrationGroups)
    .innerJoin(
      events,
      and(
        eq(events.id, registrationGroups.eventId),
        eq(events.organizationId, ctx.organizationId),
      ),
    )
    .innerJoin(
      organizations,
      eq(organizations.id, registrationGroups.organizationId),
    )
    .where(
      and(
        eq(registrationGroups.organizationId, ctx.organizationId),
        inArray(registrationGroups.id, groupIds),
      ),
    );
  const groupById = new Map(groupRows.map((row) => [row.id, row]));
  const referencedUploads = groupRows.length
    ? await db
        .select({
          registrationGroupId: registrationFormUploads.registrationGroupId,
          eventId: registrationFormUploads.eventId,
          objectId: registrationFormUploads.objectId,
          fieldKey: registrationFormUploads.fieldKey,
        })
        .from(registrationFormUploads)
        .where(
          and(
            eq(registrationFormUploads.organizationId, ctx.organizationId),
            inArray(
              registrationFormUploads.registrationGroupId,
              groupRows.map((row) => row.id),
            ),
            inArray(registrationFormUploads.eventId, [
              ...new Set(groupRows.map((row) => row.eventId)),
            ]),
            sql`${registrationFormUploads.consumedAt} is not null`,
          ),
        )
    : [];
  const uploadKeys = new Set(
    referencedUploads.map(
      (upload) =>
        `${upload.registrationGroupId}:${upload.eventId}:${upload.fieldKey}:${upload.objectId}`,
    ),
  );
  const customAnswersOf = (item: import('@nennbox/core').Entry) =>
    customAnswersFor(item, groupById.get(item.registrationGroupId), uploadKeys);
  const peopleRows = await db
    .select({
      entryId: entries.id,
      firstName: people.firstName,
      lastName: people.lastName,
      dateOfBirth: people.dateOfBirth,
      country: people.country,
      email: people.email,
      emailVerified: entries.verificationStatus,
    })
    .from(entries)
    .innerJoin(
      people,
      and(
        eq(people.id, entries.driverPersonId),
        eq(people.organizationId, ctx.organizationId),
      ),
    )
    .where(
      and(
        eq(entries.organizationId, ctx.organizationId),
        inArray(entries.id, ids),
      ),
    );
  const vehicleRows = await db
    .select({
      entryId: entries.id,
      make: vehicles.make,
      model: vehicles.model,
      year: vehicles.year,
      imageUrl: vehicles.imageUrl,
      registration: vehicles.registration,
      vehicleType: vehicles.vehicleType,
      displacementCc: vehicles.displacementCc,
      cylinders: vehicles.cylinders,
      transponderNumber: vehicles.transponderNumber,
      vehiclePassNumber: vehicles.vehiclePassNumber,
      ownerName: vehicles.ownerName,
      history: vehicles.history,
    })
    .from(entries)
    .innerJoin(
      vehicles,
      and(
        eq(vehicles.id, entries.vehicleId),
        eq(vehicles.organizationId, ctx.organizationId),
      ),
    )
    .where(
      and(
        eq(entries.organizationId, ctx.organizationId),
        inArray(entries.id, ids),
      ),
    );
  const classRows = await db
    .select({
      entryId: entries.id,
      code: eventClasses.code,
      name: eventClasses.name,
      vehicleType: eventClasses.vehicleType,
      passengerMode: eventClasses.passengerMode,
    })
    .from(entries)
    .innerJoin(
      eventClasses,
      and(
        eq(eventClasses.id, entries.classId),
        eq(eventClasses.eventId, entries.eventId),
        eq(eventClasses.organizationId, ctx.organizationId),
      ),
    )
    .where(
      and(
        eq(entries.organizationId, ctx.organizationId),
        inArray(entries.id, ids),
      ),
    );
  const invoiceByGroup = await loadInvoiceSummaries(db, ctx, groupIds);
  const driverContexts = await loadDriverContexts(db, ctx, ids);
  const consentsByGroup = await loadConsentEvidence(db, ctx, groupIds);
  const challenge = await loadChallengeHistory(db, ctx, ids);
  const historyByEntry = await loadEntryAdminHistory(
    db,
    ctx,
    ids,
    challenge.items,
  );
  const { passengers, spareVehicles } = await loadPassengerDetails(
    db,
    ctx,
    ids,
  );
  const drivers = new Map(peopleRows.map((row) => [row.entryId, row]));
  const vehiclesByEntry = new Map(vehicleRows.map((row) => [row.entryId, row]));
  const classesByEntry = new Map(classRows.map((row) => [row.entryId, row]));
  const passengerModeFor = (
    item: import('@nennbox/core').Entry,
    classMode: string | undefined,
  ): PassengerMode => {
    const group = groupById.get(item.registrationGroupId);
    return effectivePassengerMode(
      registrationFeatureEnabled(
        group?.organizationConfig,
        group?.eventConfig,
        'passenger',
      ),
      (classMode ?? 'none') as PassengerMode,
    );
  };
  return items.map((item) => {
    const driver = drivers.get(item.id);
    const context = driverContexts.get(item.id);
    const vehicle = vehiclesByEntry.get(item.id);
    const eventClass = classesByEntry.get(item.id);
    const adminHistory = (historyByEntry.get(item.id) ?? []).sort((a, b) =>
      a.occurredAt.localeCompare(b.occurredAt),
    );
    return {
      ...item,
      adminHistory,
      adminDetails: {
        driver: {
          name: [driver?.firstName, driver?.lastName].filter(Boolean).join(' '),
          firstName: driver?.firstName ?? '',
          lastName: driver?.lastName ?? '',
          dateOfBirth: driver?.dateOfBirth ?? null,
          country: driver?.country ?? null,
          email: driver?.email ?? null,
          emailVerified: driver?.emailVerified === 'verified',
          phone: context?.phone ?? null,
          ...(item.formSnapshotVersion || context?.bloodGroup
            ? { bloodGroup: context?.bloodGroup ?? null }
            : {}),
          ...(item.formSnapshotVersion || context?.licenseNumber
            ? { licenseNumber: context?.licenseNumber ?? null }
            : {}),
          street: context?.street ?? null,
          postalCode: context?.postalCode ?? null,
          city: context?.city ?? null,
          emergencyContactName: context?.emergencyContactName ?? null,
          emergencyContactPhone: context?.emergencyContactPhone ?? null,
          publicationPreference: context?.publicationPreference ?? null,
          identityShared: context?.identityShared ?? false,
          registrationEntryCount: context?.registrationEntryCount ?? 1,
        },
        vehicle: {
          make: vehicle?.make ?? '',
          model: vehicle?.model ?? '',
          year: vehicle?.year ?? null,
          imageUrl: vehicle?.imageUrl ?? null,
          registration: vehicle?.registration ?? null,
          vehicleType: vehicle?.vehicleType ?? null,
          displacementCc: vehicle?.displacementCc ?? null,
          cylinders: vehicle?.cylinders ?? null,
          ...(item.formSnapshotVersion || vehicle?.transponderNumber
            ? { transponderNumber: vehicle?.transponderNumber ?? null }
            : {}),
          ...(item.formSnapshotVersion || vehicle?.vehiclePassNumber
            ? { vehiclePassNumber: vehicle?.vehiclePassNumber ?? null }
            : {}),
          ownerName: vehicle?.ownerName ?? null,
          history: vehicle?.history ?? null,
        },
        passengerMode: passengerModeFor(item, eventClass?.passengerMode),
        passenger: passengers.get(item.id) ?? null,
        spareVehicle: spareVehicles.get(item.id) ?? null,
        invoice: invoiceByGroup.get(item.registrationGroupId) ?? null,
        ...(challenge.lockedAtByGroup.has(item.registrationGroupId)
          ? {
              challengeLock: {
                lockedAt: challenge.lockedAtByGroup
                  .get(item.registrationGroupId)!
                  .toISOString(),
              },
            }
          : {}),
        consents: consentsByGroup.get(item.registrationGroupId) ?? [],
        eventClass: {
          code: eventClass?.code ?? '',
          name: eventClass?.name ?? '',
          ...(eventClass
            ? {
                vehicleType: eventClass.vehicleType as
                  'car' | 'motorcycle' | 'kart' | 'other',
              }
            : {}),
        },
        startNumber: item.assignedStartNumber ?? null,
        customAnswers: customAnswersOf(item),
      },
    };
  });
}

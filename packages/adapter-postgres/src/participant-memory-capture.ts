import { and, desc, eq, gt, inArray, notInArray, sql } from 'drizzle-orm';
import {
  normalizeTeamEmail,
  type ParticipantMemoryRetention,
} from '@nennbox/core';
import type { TransactionDatabase } from './database.js';
import { events } from './schema/organization.js';
import {
  entries,
  people,
  registrationGroups,
  vehicles,
} from './schema/entries.js';
import { captureDocuments } from './participant-memory-capture-documents.js';
import {
  participantMemoryConsents,
  participantMemoryPassengers,
  participantMemoryProfiles,
  participantMemoryVehicles,
} from './participant-memory-schema.js';
import {
  activeConsent,
  lockParticipant,
  memoryEnabled,
  memoryOwner,
  participantMemoryProcessBounds,
  purgeParticipantData,
  retentionCutoff,
} from './participant-memory-support.js';

const norm = (value: string | null) =>
  (value ?? '').trim().toLowerCase().replace(/\s+/g, '');
/** One vehicle, however often it was entered: VIN, else registration, else make/model/year. */
export function vehicleFingerprint(v: {
  vin: string | null;
  registration: string | null;
  make: string;
  model: string;
  year: number | null;
}) {
  if (norm(v.vin)) return `vin:${norm(v.vin)}`;
  if (norm(v.registration)) return `reg:${norm(v.registration)}`;
  return `mm:${norm(v.make)}|${norm(v.model)}|${v.year ?? ''}`;
}

/**
 * Makes the memory of one participant equal to what the verified entries of this
 * organization say today. The memory belongs to a person, not to a contact
 * address: only the person whose own address this is (see `memoryOwner`), only
 * entries inside the retention period, only entries that still exist. What the
 * sources no longer support is removed in the same transaction, so a deleted
 * entry or a rejected document does not linger as a copy.
 * Callers hold the participant lock. Returns false without consent.
 */
export async function captureParticipantMemory(
  tx: TransactionDatabase,
  organizationId: string,
  email: string,
  bounds: ParticipantMemoryRetention = participantMemoryProcessBounds(),
): Promise<boolean> {
  if (!(await memoryEnabled(tx, organizationId))) return false;
  const consent = await activeConsent(tx, organizationId, email);
  if (!consent) {
    await purgeParticipantData(tx, organizationId, email);
    return false;
  }
  const owner = await memoryOwner(tx, organizationId, email);
  if (!owner || owner !== consent.ownerPersonId) {
    await purgeParticipantData(tx, organizationId, email);
    return false;
  }
  const cutoff = await retentionCutoff(
    tx,
    organizationId,
    bounds,
    new Date(),
    consent.retentionDays,
  );
  const groups = owner
    ? await tx
        .select({
          id: registrationGroups.id,
          phone: registrationGroups.phone,
          street: registrationGroups.street,
          postalCode: registrationGroups.postalCode,
          city: registrationGroups.city,
          bloodGroup: sql<null>`null`,
          licenseNumber: registrationGroups.licenseNumber,
          licenseValidUntil: registrationGroups.licenseValidUntil,
          emergencyContactName: sql<null>`null`,
          emergencyContactPhone: sql<null>`null`,
          firstName: people.firstName,
          lastName: people.lastName,
          dateOfBirth: people.dateOfBirth,
          country: people.country,
          eventName: events.name,
          eventStartsOn: events.startsOn,
          createdAt: registrationGroups.createdAt,
        })
        .from(registrationGroups)
        .innerJoin(
          people,
          and(
            eq(people.organizationId, registrationGroups.organizationId),
            eq(people.id, registrationGroups.personId),
            eq(people.id, owner),
            sql`${people.deletedAt} is null`,
          ),
        )
        .innerJoin(
          events,
          and(
            eq(events.organizationId, registrationGroups.organizationId),
            eq(events.id, registrationGroups.eventId),
          ),
        )
        .where(
          and(
            eq(registrationGroups.organizationId, organizationId),
            sql`lower(trim(${registrationGroups.contactEmail})) = ${email}`,
            sql`exists (select 1 from entry e where e.organization_id = ${registrationGroups.organizationId} and e.registration_group_id = ${registrationGroups.id} and e.driver_person_id = ${owner} and e.verification_status = 'verified' and e.deleted_at is null and e.created_at > ${cutoff})`,
          ),
        )
        .orderBy(desc(registrationGroups.createdAt))
    : [];
  const latest = groups[0];
  if (!owner || !latest) {
    await purgeParticipantData(tx, organizationId, email);
    return true;
  }
  const { id, eventName, eventStartsOn, createdAt, ...fields } = latest;
  void id;
  const profile = {
    ...fields,
    sourceEventName: eventName,
    sourceEventStartsOn: String(eventStartsOn),
    capturedAt: createdAt,
  };
  await tx
    .insert(participantMemoryProfiles)
    .values({ organizationId, email, ...profile })
    .onConflictDoUpdate({
      target: [
        participantMemoryProfiles.organizationId,
        participantMemoryProfiles.email,
      ],
      set: profile,
    });
  const verified = and(
    eq(entries.organizationId, organizationId),
    inArray(
      entries.registrationGroupId,
      groups.map((group) => group.id),
    ),
    eq(entries.driverPersonId, owner),
    eq(entries.verificationStatus, 'verified'),
    sql`${entries.deletedAt} is null`,
    gt(entries.createdAt, cutoff),
  );
  const sourceVehicles = await tx
    .select({
      make: vehicles.make,
      model: vehicles.model,
      year: vehicles.year,
      registration: vehicles.registration,
      vin: vehicles.vin,
      vehicleType: vehicles.vehicleType,
      displacementCc: vehicles.displacementCc,
      cylinders: vehicles.cylinders,
      transponderNumber: vehicles.transponderNumber,
      vehiclePassNumber: vehicles.vehiclePassNumber,
      ownerName: vehicles.ownerName,
      capturedAt: entries.createdAt,
    })
    .from(entries)
    .innerJoin(
      vehicles,
      and(
        eq(vehicles.organizationId, entries.organizationId),
        eq(vehicles.id, entries.vehicleId),
        sql`${vehicles.deletedAt} is null`,
      ),
    )
    .where(verified)
    .orderBy(desc(entries.createdAt));
  const seen = new Set<string>();
  for (const vehicle of sourceVehicles) {
    const fingerprint = vehicleFingerprint(vehicle);
    if (seen.has(fingerprint)) continue;
    seen.add(fingerprint);
    const { capturedAt, ...values } = vehicle;
    await tx
      .insert(participantMemoryVehicles)
      .values({ organizationId, email, fingerprint, ...values, capturedAt })
      .onConflictDoUpdate({
        target: [
          participantMemoryVehicles.organizationId,
          participantMemoryVehicles.email,
          participantMemoryVehicles.fingerprint,
        ],
        set: { ...values, capturedAt },
      });
  }
  await tx
    .delete(participantMemoryVehicles)
    .where(
      and(
        eq(participantMemoryVehicles.organizationId, organizationId),
        eq(participantMemoryVehicles.email, email),
        seen.size
          ? notInArray(participantMemoryVehicles.fingerprint, [...seen])
          : undefined,
      ),
    );
  // There is no separate third-party consent flow. Do not copy their identity.
  await tx
    .delete(participantMemoryPassengers)
    .where(
      and(
        eq(participantMemoryPassengers.organizationId, organizationId),
        eq(participantMemoryPassengers.email, email),
      ),
    );
  await captureDocuments(tx, organizationId, email, verified);
  return true;
}

/** Hook for verification: keep an already consenting participant's memory current. Never throws into the caller. */
export async function refreshParticipantMemoryForGroup(
  tx: TransactionDatabase,
  organizationId: string,
  registrationGroupId: string,
): Promise<void> {
  try {
    await tx.transaction(async (savepoint) => {
      const previous = await savepoint.execute<{ timeout: string }>(
        sql`select current_setting('lock_timeout') as timeout`,
      );
      await savepoint.execute(sql`set local lock_timeout = '250ms'`);
      try {
        if (!(await memoryEnabled(savepoint, organizationId))) return;
        const [group] = await savepoint
          .select({ email: registrationGroups.contactEmail })
          .from(registrationGroups)
          .where(
            and(
              eq(registrationGroups.organizationId, organizationId),
              eq(registrationGroups.id, registrationGroupId),
            ),
          );
        if (!group?.email) return;
        const email = normalizeTeamEmail(group.email);
        await lockParticipant(savepoint, organizationId, email);
        if (await captureParticipantMemory(savepoint, organizationId, email)) {
          await savepoint
            .update(participantMemoryConsents)
            .set({ lastUsedAt: new Date() })
            .where(
              and(
                eq(participantMemoryConsents.organizationId, organizationId),
                eq(participantMemoryConsents.email, email),
                sql`${participantMemoryConsents.revokedAt} is null`,
              ),
            );
        }
      } finally {
        // A failed statement aborts this savepoint; its rollback restores the
        // setting even when PostgreSQL rejects this restoration statement.
        await savepoint.execute(
          sql`select set_config('lock_timeout', ${previous.rows[0]!.timeout}, true)`,
        );
      }
    });
  } catch {
    // Memory is a convenience; it must never break an email verification.
  }
}

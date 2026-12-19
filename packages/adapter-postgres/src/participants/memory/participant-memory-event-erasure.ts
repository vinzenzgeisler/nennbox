import { and, eq, sql } from 'drizzle-orm';
import { normalizeTeamEmail } from '@nennbox/core';
import type { TransactionDatabase } from '../../database.js';
import {
  participantMemoryPassengers,
  participantMemoryProfiles,
} from '../../participant-memory-schema.js';
import {
  activeConsent,
  lockOrganization,
  lockParticipant,
  memoryEnabled,
  memoryOwner,
  purgeParticipantData,
} from './participant-memory-support.js';

/**
 * Capture lineage BEFORE either phase destroys contact/person lookups. Keep the
 * organization memory lock through the source mutation and reconciliation.
 * Independent own-purpose consent retains only the owner's non-health snapshot;
 * never re-capture a redacted old event over a newer snapshot.
 */
export async function prepareEventMemoryErasure(
  tx: TransactionDatabase,
  organizationId: string,
  eventId: string,
) {
  await lockOrganization(tx, organizationId);
  const rows = await tx.execute<{ email: string | null }>(sql`
    select contact_email as email from registration_group
      where organization_id = ${organizationId} and event_id = ${eventId}
    union select coalesce(p.email_normalized,p.email) from person p
      where p.organization_id = ${organizationId} and (
        exists(select 1 from registration_group g where g.organization_id = p.organization_id and g.person_id = p.id and g.event_id = ${eventId})
        or exists(select 1 from entry e where e.organization_id = p.organization_id and e.driver_person_id = p.id and e.event_id = ${eventId}))
    union select m.email from participant_memory_document m
      join entry_document d on d.organization_id = m.organization_id and d.object_id = m.object_id
      where d.organization_id = ${organizationId} and d.event_id = ${eventId}`);
  const addresses = new Set<string>();
  for (const row of rows.rows) {
    try {
      if (row.email) addresses.add(normalizeTeamEmail(row.email));
    } catch {
      /* Invalid legacy address identifies no memory. */
    }
  }
  const enabled = await memoryEnabled(tx, organizationId);
  const lineage: Array<{ email: string; keep: boolean }> = [];
  for (const email of [...addresses].sort()) {
    await lockParticipant(tx, organizationId, email);
    const consent = await activeConsent(tx, organizationId, email);
    const owner = await memoryOwner(tx, organizationId, email);
    // The consent is given for an identified person, never a shared group contact.
    lineage.push({
      email,
      keep: Boolean(
        enabled && consent?.ownerPersonId && consent.ownerPersonId === owner,
      ),
    });
  }
  return async () => {
    for (const { email, keep } of lineage) {
      if (!keep) {
        await purgeParticipantData(tx, organizationId, email);
        continue;
      }
      await tx
        .update(participantMemoryProfiles)
        .set({
          bloodGroup: null,
          emergencyContactName: null,
          emergencyContactPhone: null,
        })
        .where(
          and(
            eq(participantMemoryProfiles.organizationId, organizationId),
            eq(participantMemoryProfiles.email, email),
          ),
        );
      // No own third-party consent exists; neither co-driver nor emergency contacts survive.
      await tx
        .delete(participantMemoryPassengers)
        .where(
          and(
            eq(participantMemoryPassengers.organizationId, organizationId),
            eq(participantMemoryPassengers.email, email),
          ),
        );
    }
  };
}

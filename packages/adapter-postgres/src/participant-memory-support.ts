import {
  currentMemoryTerms,
  honorsMemoryVersion,
} from './participant-memory-terms.js';
import { and, eq, sql } from 'drizzle-orm';
import {
  defaultParticipantMemoryRetention,
  effectiveParticipantMemoryRetentionDays,
  type ParticipantMemoryRetention,
} from '@nennbox/core';
import type { TransactionDatabase } from './database.js';
import { people } from './schema/entries.js';
import {
  participantMemoryAccess,
  participantMemoryConsents,
  participantMemoryDocuments,
  participantMemoryPassengers,
  participantMemoryProfiles,
  participantMemorySettings,
  participantMemoryVehicles,
} from './participant-memory-schema.js';

export const DAY_MS = 24 * 60 * 60 * 1000;
/** Revoked consent rows are the only trace left; they follow the statutory limitation period. */
export const CONSENT_LOG_RETENTION_DAYS = 1095;

/**
 * Serializes everything that touches one participant's memory in one organization.
 * Participant work shares the organization lock; switching the feature off takes it
 * exclusively, so no capture can slip in behind a purge. Locks are advisory and
 * tenant-scoped, never table-wide.
 */
export const lockParticipant = async (
  tx: TransactionDatabase,
  organizationId: string,
  email: string,
) => {
  await tx.execute(
    sql`select pg_advisory_xact_lock_shared(hashtextextended(${`nennbox.participant-memory.org:${organizationId}`}, 0))`,
  );
  await tx.execute(
    sql`select pg_advisory_xact_lock(hashtextextended(${`nennbox.participant-memory:${organizationId}:${email}`}, 0))`,
  );
};
export const lockOrganization = (
  tx: TransactionDatabase,
  organizationId: string,
) =>
  tx.execute(
    sql`select pg_advisory_xact_lock(hashtextextended(${`nennbox.participant-memory.org:${organizationId}`}, 0))`,
  );

export async function loadSettings(
  tx: TransactionDatabase,
  organizationId: string,
) {
  const [row] = await tx
    .select()
    .from(participantMemorySettings)
    .where(eq(participantMemorySettings.organizationId, organizationId));
  return row ?? null;
}
export async function memoryEnabled(
  tx: TransactionDatabase,
  organizationId: string,
) {
  return Boolean((await loadSettings(tx, organizationId))?.enabled);
}
export async function retentionCutoff(
  tx: TransactionDatabase,
  organizationId: string,
  bounds: ParticipantMemoryRetention,
  consent?: { retentionDays: number | null } | null,
  now = new Date(),
) {
  const settings = await loadSettings(tx, organizationId);
  const days =
    consent?.retentionDays ??
    effectiveParticipantMemoryRetentionDays(settings?.retentionDays, bounds);
  return new Date(now.getTime() - days * DAY_MS);
}
/**
 * Retention applied when a change of a source entry reaches the memory from code
 * that has no repository at hand (verification, entry deletion). Set once by the
 * repository of this process; the cleanup task gets its bounds passed explicitly.
 */
let processBounds: ParticipantMemoryRetention =
  defaultParticipantMemoryRetention;
export const setParticipantMemoryProcessBounds = (
  bounds: ParticipantMemoryRetention,
) => {
  processBounds = bounds;
};
export const participantMemoryProcessBounds = () => processBounds;

/**
 * The one person this address belongs to in this organization: the only person
 * of the organization whose own e-mail it is. Registrations made through someone
 * else's address (child, colleague) carry that address too, so an address held by
 * two persons identifies nobody; then nothing is remembered. Null in that case.
 */
export async function memoryOwner(
  tx: TransactionDatabase,
  organizationId: string,
  email: string,
): Promise<string | null> {
  const holders = await tx
    .select({ id: people.id })
    .from(people)
    .where(
      and(
        eq(people.organizationId, organizationId),
        sql`${people.deletedAt} is null`,
        sql`lower(trim(coalesce(${people.emailNormalized}, ${people.email}))) = ${email}`,
      ),
    )
    .limit(2);
  return holders.length === 1 ? holders[0]!.id : null;
}

/** Any open consent, whatever wording it was given under. */
export async function openConsent(
  tx: TransactionDatabase,
  organizationId: string,
  email: string,
) {
  const [row] = await tx
    .select()
    .from(participantMemoryConsents)
    .where(
      and(
        eq(participantMemoryConsents.organizationId, organizationId),
        eq(participantMemoryConsents.email, email),
        sql`${participantMemoryConsents.revokedAt} is null`,
      ),
    );
  return row ?? null;
}
/** Consent that counts: open and given under the wording in force. An older wording needs a new consent. */
export async function activeConsent(
  tx: TransactionDatabase,
  organizationId: string,
  email: string,
) {
  const row = await openConsent(tx, organizationId, email);
  const cutoff = await retentionCutoff(
    tx,
    organizationId,
    participantMemoryProcessBounds(),
    row,
  );
  return row &&
    row.lastUsedAt > cutoff &&
    honorsMemoryVersion(
      await currentMemoryTerms(tx, organizationId),
      row.wordingVersion,
    )
    ? row
    : null;
}
export async function hasStoredData(
  tx: TransactionDatabase,
  organizationId: string,
  email: string,
) {
  for (const table of [
    participantMemoryProfiles,
    participantMemoryVehicles,
    participantMemoryPassengers,
    participantMemoryDocuments,
  ] as const) {
    const [row] = await tx
      .select({ one: sql<number>`1` })
      .from(table)
      .where(
        and(eq(table.organizationId, organizationId), eq(table.email, email)),
      )
      .limit(1);
    if (row) return true;
  }
  return false;
}
/** Deletes the copies stored for one address in one organization; nothing else. Returns the row count. */
export async function purgeParticipantData(
  tx: TransactionDatabase,
  organizationId: string,
  email: string,
) {
  let removed = 0;
  for (const table of [
    participantMemoryProfiles,
    participantMemoryVehicles,
    participantMemoryPassengers,
    participantMemoryDocuments,
  ] as const) {
    const rows = await tx
      .delete(table)
      .where(
        and(eq(table.organizationId, organizationId), eq(table.email, email)),
      )
      .returning({ email: table.email });
    removed += rows.length;
  }
  return removed;
}
/** Deletes one participant's stored data in one organization; consent log and entries stay. */
export async function purgeParticipant(
  tx: TransactionDatabase,
  organizationId: string,
  email: string,
  options: { revokeSessions: boolean } = { revokeSessions: false },
) {
  const removed = await purgeParticipantData(tx, organizationId, email);
  // Open links die with the data they would have opened; sessions only when asked.
  await tx
    .update(participantMemoryAccess)
    .set({ revokedAt: new Date() })
    .where(
      and(
        eq(participantMemoryAccess.organizationId, organizationId),
        eq(participantMemoryAccess.email, email),
        sql`${participantMemoryAccess.revokedAt} is null`,
        options.revokeSessions
          ? sql`true`
          : sql`${participantMemoryAccess.purpose} <> 'session'`,
      ),
    );
  return removed;
}
export type ConsentEndReason =
  'withdrawn' | 'deleted' | 'disabled' | 'expired' | 'superseded' | 'erased';
/** Ends the consent and drops the cleartext address; the keyed hash stays as proof. */
export async function closeConsent(
  tx: TransactionDatabase,
  organizationId: string,
  email: string,
  reason: ConsentEndReason,
) {
  await tx
    .update(participantMemoryConsents)
    .set({
      revokedAt: new Date(),
      revokedReason: reason,
      email: null,
      ownerPersonId: null,
    })
    .where(
      and(
        eq(participantMemoryConsents.organizationId, organizationId),
        eq(participantMemoryConsents.email, email),
        sql`${participantMemoryConsents.revokedAt} is null`,
      ),
    );
}

/** A consent-bound identity remains usable after event anonymization, never after address reassignment. */
export async function consentMemoryOwner(
  tx: TransactionDatabase,
  org: string,
  email: string,
) {
  const consent = await activeConsent(tx, org, email);
  if (!consent?.ownerPersonId) return null;
  const owner = await memoryOwner(tx, org, email);
  if (owner) return owner === consent.ownerPersonId ? owner : null;
  const holders = await tx
    .select({ id: people.id })
    .from(people)
    .where(
      and(
        eq(people.organizationId, org),
        sql`${people.deletedAt} is null`,
        sql`lower(trim(coalesce(${people.emailNormalized}, ${people.email}))) = ${email}`,
      ),
    )
    .limit(1);
  if (holders.length) return null;
  const [former] = await tx
    .select({ deletedAt: people.deletedAt })
    .from(people)
    .where(
      and(eq(people.organizationId, org), eq(people.id, consent.ownerPersonId)),
    );
  return former?.deletedAt ? consent.ownerPersonId : null;
}

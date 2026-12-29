import {
  currentMemoryTerms,
  honorsMemoryVersion,
} from './participant-memory-terms.js';
import { and, eq, lt, sql } from 'drizzle-orm';
import {
  assertParticipantMemoryRetention,
  effectiveParticipantMemoryRetentionDays,
  type ParticipantMemoryRetention,
} from '@nennbox/core';
import type { Database } from './database.js';
import {
  participantMemoryAccess,
  participantMemoryAudit,
  participantMemoryRequests,
  participantMemoryConsents,
  participantMemoryDocuments,
  participantMemoryPassengers,
  participantMemoryProfiles,
  participantMemoryVehicles,
} from './participant-memory-schema.js';
import {
  CONSENT_LOG_RETENTION_DAYS,
  DAY_MS,
  lockOrganization,
  loadSettings,
  purgeParticipantData,
} from './participant-memory-support.js';

export interface ParticipantMemoryCleanupResult {
  removed: number;
  consentsClosed: number;
}

/**
 * Deletes expired memory data of exactly one organization. Work is done in
 * an atomic tenant transaction under the memory lock. Every statement filters
 * by organization id; other tenants are not blocked.
 */
export function createParticipantMemoryCleanup(
  db: Database,
  bounds: ParticipantMemoryRetention,
  batchSize = 500,
) {
  assertParticipantMemoryRetention(bounds);
  if (!Number.isSafeInteger(batchSize) || batchSize < 1)
    throw new Error('Invalid cleanup batch size');
  return {
    async cleanupOrganization(
      organizationId: string,
      now = new Date(),
    ): Promise<ParticipantMemoryCleanupResult> {
      return db.transaction(async (tx) => {
        await lockOrganization(tx, organizationId);
        const legacyDays = effectiveParticipantMemoryRetentionDays(
          (await loadSettings(tx, organizationId))?.retentionDays,
          bounds,
        );
        let removed = 0;
        let supersededClosed = 0;
        const terms = await currentMemoryTerms(tx, organizationId);
        const openConsents = await tx
          .select()
          .from(participantMemoryConsents)
          .where(
            and(
              eq(participantMemoryConsents.organizationId, organizationId),
              sql`${participantMemoryConsents.revokedAt} is null`,
            ),
          );
        for (const consent of openConsents) {
          if (honorsMemoryVersion(terms, consent.wordingVersion)) continue;
          if (consent.email)
            removed += await purgeParticipantData(
              tx,
              organizationId,
              consent.email,
            );
          await tx
            .update(participantMemoryConsents)
            .set({
              revokedAt: now,
              revokedReason: 'superseded',
              email: null,
              ownerPersonId: null,
            })
            .where(
              and(
                eq(participantMemoryConsents.organizationId, organizationId),
                eq(participantMemoryConsents.id, consent.id),
              ),
            );
          supersededClosed++;
        }

        await tx
          .update(participantMemoryProfiles)
          .set({
            bloodGroup: null,
            emergencyContactName: null,
            emergencyContactPhone: null,
          })
          .where(eq(participantMemoryProfiles.organizationId, organizationId));
        await tx
          .delete(participantMemoryPassengers)
          .where(
            eq(participantMemoryPassengers.organizationId, organizationId),
          );
        const addresses = await tx.execute<{ email: string }>(sql`
          select email from participant_memory_profile where organization_id = ${organizationId}
          union select email from participant_memory_vehicle where organization_id = ${organizationId}
          union select email from participant_memory_passenger where organization_id = ${organizationId}
          union select email from participant_memory_document where organization_id = ${organizationId}`);
        for (const { email } of addresses.rows) {
          const [consent] = await tx
            .select()
            .from(participantMemoryConsents)
            .where(
              and(
                eq(participantMemoryConsents.organizationId, organizationId),
                eq(participantMemoryConsents.email, email),
                sql`${participantMemoryConsents.revokedAt} is null`,
              ),
            );
          if (
            !consent ||
            !honorsMemoryVersion(terms, consent.wordingVersion) ||
            consent.lastUsedAt <=
              new Date(
                now.getTime() - (consent.retentionDays ?? legacyDays) * DAY_MS,
              )
          )
            removed += await purgeParticipantData(tx, organizationId, email);
        }
        // Consent whose data is gone has nothing left to cover: close it.
        const closed = await tx
          .update(participantMemoryConsents)
          .set({
            revokedAt: now,
            revokedReason: 'expired',
            email: null,
            ownerPersonId: null,
          })
          .where(
            and(
              eq(participantMemoryConsents.organizationId, organizationId),
              sql`${participantMemoryConsents.revokedAt} is null`,
              sql`${participantMemoryConsents.lastUsedAt} < ${now}::timestamptz - (coalesce(${participantMemoryConsents.retentionDays}, ${legacyDays}) * interval '24 hours')`,
              ...[
                participantMemoryProfiles,
                participantMemoryVehicles,
                participantMemoryPassengers,
                participantMemoryDocuments,
              ].map(
                (table) =>
                  sql`not exists (select 1 from ${table} where ${table.organizationId} = ${participantMemoryConsents.organizationId} and ${table.email} = ${participantMemoryConsents.email})`,
              ),
            ),
          )
          .returning({ id: participantMemoryConsents.id });
        // Revoked consent rows are the only trace kept; they follow the fixed log retention.
        await tx
          .delete(participantMemoryConsents)
          .where(
            and(
              eq(participantMemoryConsents.organizationId, organizationId),
              lt(
                participantMemoryConsents.revokedAt,
                new Date(now.getTime() - CONSENT_LOG_RETENTION_DAYS * DAY_MS),
              ),
            ),
          );
        // Erasure audit follows the consent log; stuck link requests never outlive a day.
        await tx
          .delete(participantMemoryAudit)
          .where(
            and(
              eq(participantMemoryAudit.organizationId, organizationId),
              lt(
                participantMemoryAudit.occurredAt,
                new Date(now.getTime() - CONSENT_LOG_RETENTION_DAYS * DAY_MS),
              ),
            ),
          );
        await tx
          .delete(participantMemoryRequests)
          .where(
            and(
              eq(participantMemoryRequests.organizationId, organizationId),
              lt(
                participantMemoryRequests.createdAt,
                new Date(now.getTime() - DAY_MS),
              ),
            ),
          );
        await tx
          .delete(participantMemoryAccess)
          .where(
            and(
              eq(participantMemoryAccess.organizationId, organizationId),
              lt(
                participantMemoryAccess.expiresAt,
                new Date(now.getTime() - DAY_MS),
              ),
            ),
          );
        return { removed, consentsClosed: supersededClosed + closed.length };
      });
    },
  };
}

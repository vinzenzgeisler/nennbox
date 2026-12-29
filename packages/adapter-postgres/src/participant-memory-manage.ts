import { and, eq, sql } from 'drizzle-orm';
import {
  effectiveParticipantMemoryRetentionDays,
  type ParticipantMemoryBounds,
  type ParticipantMemoryIdentity,
  type RequestContext,
} from '@nennbox/core';
import type { Database } from './database.js';
import { participantMemoryVehicles } from './participant-memory-schema.js';
import {
  activeConsent,
  consentMemoryOwner,
  loadSettings,
  lockParticipant,
} from './participant-memory-support.js';
import { currentMemoryTerms } from './participant-memory-terms.js';

/** Management never depends on an open event and never grants adoption rights. */
export function createParticipantMemoryManage(
  db: Database,
  bounds: ParticipantMemoryBounds,
) {
  return {
    async manage(ctx: RequestContext, identity: ParticipantMemoryIdentity) {
      if (ctx.organizationId !== identity.organizationId) return null;
      return db.transaction(async (tx) => {
        const { organizationId: org, email } = identity;
        await lockParticipant(tx, org, email);
        const settings = await loadSettings(tx, org);
        if (!settings?.enabled) return null;
        const terms = await currentMemoryTerms(tx, org);
        const consent = await activeConsent(tx, org, email);
        const owner = consent ? await consentMemoryOwner(tx, org, email) : null;
        const vehicles =
          consent && owner
            ? await tx
                .select({
                  id: participantMemoryVehicles.id,
                  make: participantMemoryVehicles.make,
                  model: participantMemoryVehicles.model,
                  year: participantMemoryVehicles.year,
                  displacementCc: participantMemoryVehicles.displacementCc,
                })
                .from(participantMemoryVehicles)
                .where(
                  and(
                    eq(participantMemoryVehicles.organizationId, org),
                    eq(participantMemoryVehicles.email, email),
                  ),
                )
                .orderBy(sql`${participantMemoryVehicles.capturedAt} desc`)
            : [];
        return {
          consent: {
            granted: Boolean(consent && owner),
            grantedAt:
              consent && owner ? consent.grantedAt.toISOString() : null,
            wordingVersion: terms.version,
            terms: terms.text,
          },
          retentionDays:
            consent?.retentionDays ??
            effectiveParticipantMemoryRetentionDays(
              settings.retentionDays,
              bounds,
            ),
          vehicles: vehicles.map((vehicle) => ({
            id: vehicle.id,
            label: [vehicle.make, vehicle.model].filter(Boolean).join(' '),
            description: [
              vehicle.year,
              vehicle.displacementCc ? `${vehicle.displacementCc} cm³` : null,
            ]
              .filter(Boolean)
              .join(' · '),
          })),
        };
      });
    },
  };
}

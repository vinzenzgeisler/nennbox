import { lockEventShared } from '../../guards/event-write-guard.js';
import { and, eq, isNull, sql } from 'drizzle-orm';
import {
  driverPortalAuditEvents,
  driverPortalSessions,
} from '../../schema/driver-portal.js';
import { hashPersonalLinkToken } from '../../personal-link-token.js';
import { PARTICIPANT_STEP_UP_WINDOW } from './participant-access-token.js';
import { entries } from '../../schema/entries.js';
import type { RequestContext } from '@nennbox/core';
import type { Database } from '../../database.js';
import type { createDriverPortalAccess } from './driver-portal-access.js';
import { eraseGroupHealthData } from './erase-group-health.js';
const actor = 'driver-portal';

export function createDriverPortalHealth(
  db: Database,
  ownsEntry: ReturnType<typeof createDriverPortalAccess>['ownsEntry'],
  session: ReturnType<typeof createDriverPortalAccess>['healthErasureSession'],
) {
  return {
    /** Reload-safe erasure targets only; never returns the ordinary entry projection. */
    async healthErasureView(ctx: RequestContext, token: string) {
      const access = await session(ctx, token);
      if (!access) return null;
      const targets = await db
        .select({ id: entries.id })
        .from(entries)
        .where(
          and(
            eq(entries.organizationId, ctx.organizationId),
            eq(entries.eventId, access.eventId),
            eq(entries.registrationGroupId, access.groupId),
            isNull(entries.deletedAt),
          ),
        );
      return targets.length
        ? { healthErasureOnly: true as const, entries: targets }
        : null;
    },
    /**
     * Deletes the health data of the registration (blood group, emergency contact) and every
     * trace of its values in the data history and in open change requests. An ordinary session
     * needs a fresh step-up first (#291); only a session narrowed by a withdrawal erases
     * without one: erasure stays the participant's right after leaving.
     */
    async deleteHealthData(
      ctx: RequestContext,
      token: string,
      entryId: string,
    ): Promise<boolean | 'step_up_required'> {
      const entry = await ownsEntry(ctx, token, entryId);
      if (!entry) return false;
      return db.transaction(async (tx) => {
        // Lock order: event (share) first. Erasure itself is a system operation
        // and stays possible on archived events.
        const eventState = await lockEventShared(
          tx,
          ctx.organizationId,
          entry.eventId,
        );
        if (eventState === 'missing') return false;
        if (!entry.healthErasureOnly && !entry.stepUpValid) {
          // Archive mailbox confirmation never unlocks the ordinary session.
          // Only erasure accepts its fresh, session/tenant/group-bound audit proof.
          const [proof] =
            eventState === 'archived'
              ? await tx
                  .select({ id: driverPortalAuditEvents.id })
                  .from(driverPortalAuditEvents)
                  .innerJoin(
                    driverPortalSessions,
                    and(
                      eq(
                        driverPortalSessions.id,
                        driverPortalAuditEvents.sessionId,
                      ),
                      eq(
                        driverPortalSessions.organizationId,
                        driverPortalAuditEvents.organizationId,
                      ),
                    ),
                  )
                  .where(
                    and(
                      eq(
                        driverPortalAuditEvents.organizationId,
                        ctx.organizationId,
                      ),
                      eq(driverPortalAuditEvents.eventId, entry.eventId),
                      eq(
                        driverPortalAuditEvents.registrationGroupId,
                        entry.groupId,
                      ),
                      eq(driverPortalAuditEvents.action, 'step-up-confirm'),
                      eq(
                        driverPortalSessions.tokenHash,
                        hashPersonalLinkToken(token),
                      ),
                      isNull(driverPortalSessions.revokedAt),
                      sql`${driverPortalSessions.expiresAt} > now()`,
                      sql`${driverPortalAuditEvents.occurredAt} > now() - ${`${PARTICIPANT_STEP_UP_WINDOW / 60_000} minutes`}::interval`,
                    ),
                  )
                  .limit(1)
              : [];
          if (!proof) return 'step_up_required' as const;
        }
        await eraseGroupHealthData(
          tx,
          ctx.organizationId,
          entry.groupId,
          actor,
        );
        return true;
      });
    },
  };
}

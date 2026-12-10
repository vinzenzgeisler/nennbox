import { lockEventShared } from './event-write-guard.js';
import { and, eq, isNull } from 'drizzle-orm';
import { entries } from './schema/entries.js';
import type { RequestContext } from '@nennbox/core';
import type { Database } from './database.js';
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
      if (!entry.healthErasureOnly && !entry.stepUpValid)
        return 'step_up_required';
      await db.transaction(async (tx) => {
        // Lock order: event (share) first. Erasure itself is a system operation
        // and stays possible on archived events.
        await lockEventShared(tx, ctx.organizationId, entry.eventId);
        await eraseGroupHealthData(
          tx,
          ctx.organizationId,
          entry.groupId,
          actor,
        );
      });
      return true;
    },
  };
}

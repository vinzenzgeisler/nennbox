import type { RequestContext } from '@nennbox/core';
import type { Database } from './database.js';
import type { createDriverPortalAccess } from './driver-portal-access.js';
import { eraseGroupHealthData } from './erase-group-health.js';
const actor = 'driver-portal';

export function createDriverPortalHealth(
  db: Database,
  ownsEntry: ReturnType<typeof createDriverPortalAccess>['ownsEntry'],
) {
  return {
    /**
     * Deletes the health data of the registration (blood group, emergency contact) and every
     * trace of its values in the data history and in open change requests.
     */
    async deleteHealthData(
      ctx: RequestContext,
      token: string,
      entryId: string,
    ) {
      const entry = await ownsEntry(ctx, token, entryId);
      if (!entry) return false;
      await db.transaction((tx) =>
        eraseGroupHealthData(tx, ctx.organizationId, entry.groupId, actor),
      );
      return true;
    },
  };
}

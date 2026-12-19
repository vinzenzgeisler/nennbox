import { lockWritableEventOfEntry } from './guards/event-write-guard.js';
import { entries } from './schema/entries.js';
import { normalizeRequestedStartNumber } from '@nennbox/core';
import { eq, and } from 'drizzle-orm';
import { sql } from 'drizzle-orm';
import type { Database } from './database.js';
import type { EntryRepository } from '@nennbox/core';
import { mapEntry } from './entry-projection.js';
import { withAllocatedOrgaCode } from './orga-code.js';
import { reconcileParticipantMemory } from './participants/memory/participant-memory-reconcile.js';

export function createEntryWriteMethods(
  db: Database,
): Required<Pick<EntryRepository, 'create' | 'softDelete'>> {
  return {
    create: async (ctx, input, executor) =>
      withAllocatedOrgaCode(
        db,
        executor,
        ctx,
        input.eventId,
        async (tx, orgaCode) => {
          const [row] = await tx
            .insert(entries)
            .values({
              organizationId: ctx.organizationId,
              eventId: input.eventId,
              classId: input.classId,
              registrationGroupId: input.registrationGroupId,
              driverPersonId: input.driverPersonId,
              vehicleId: input.vehicleId,
              spareVehicleId: input.spareVehicleId ?? null,
              acceptanceStatus: 'pending',
              requestedStartNumber: normalizeRequestedStartNumber(
                input.requestedStartNumber,
              ),
              assignedStartNumber: normalizeRequestedStartNumber(
                input.assignedStartNumber,
              ),
              orgaCode,
              priceSnapshotVersion: input.priceSnapshotVersion,
              formSnapshotVersion: input.formSnapshotVersion,
              priceSnapshot: input.priceSnapshot ?? null,
            })
            .returning();
          return mapEntry(row!);
        },
      ),
    softDelete: async (ctx, id, reason) =>
      // A deleted entry must not live on as a remembered copy: reconcile in the same transaction.
      db.transaction(async (tx) => {
        await lockWritableEventOfEntry(tx, ctx.organizationId, id);
        const [row] = await tx
          .update(entries)
          .set({ deletedAt: new Date(), deletionReason: reason })
          .where(
            and(
              eq(entries.organizationId, ctx.organizationId),
              eq(entries.id, id),
              sql`${entries.deletedAt} is null`,
            ),
          )
          .returning();
        if (row)
          await reconcileParticipantMemory(tx, ctx.organizationId, {
            entryId: id,
          });
        return row ? mapEntry(row) : null;
      }),
  };
}

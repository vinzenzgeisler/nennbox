import {
  createEventRetentionRepository,
  expireLegalPersonalData,
  organizations,
  type Database,
} from '@nennbox/adapter-postgres';
import { organizationId, type ObjectStorageProvider } from '@nennbox/core';

/** Each event phase is atomic; object deletion resumes independently after crashes. */
export function createEventRetentionTask(deps: {
  db: Database;
  storage?: ObjectStorageProvider;
  communityOrganizationId?: string;
}) {
  const repository = createEventRetentionRepository(deps.db);
  return async () => {
    const tenants = deps.communityOrganizationId
      ? [deps.communityOrganizationId]
      : (
          await deps.db.select({ id: organizations.id }).from(organizations)
        ).map((row) => row.id);
    const failures: unknown[] = [];
    for (const tenant of tenants) {
      const ctx = { organizationId: organizationId(tenant) };
      try {
        await repository.cleanupParticipantAccess(ctx);
        await expireLegalPersonalData(deps.db, tenant);
        for (const id of await repository.dueEvents(ctx)) {
          try {
            await repository.erase(ctx, id);
          } catch (error) {
            failures.push(error);
          }
        }
        // Missing storage must not prevent health/personal DB erasure.
        if (deps.storage) {
          const objects = await repository.claimObjects(ctx);
          for (const object of objects) {
            try {
              await deps.storage.delete(ctx.organizationId, object.objectId);
              await repository.completeObject(
                ctx,
                object.objectId,
                object.claimToken,
              );
            } catch (error) {
              await repository.releaseObject(
                ctx,
                object.objectId,
                object.claimToken,
              );
              failures.push(error);
            }
          }
        }
      } catch (error) {
        failures.push(error);
      }
    }
    if (failures.length)
      throw new AggregateError(
        failures,
        'Event retention failed for some organizations',
      );
  };
}

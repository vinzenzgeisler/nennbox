import {
  createArtifactCleanupRepository,
  organizations,
  type Database,
} from '@nennbox/adapter-postgres';
import {
  organizationId,
  type ArtifactCleanupRepository,
  type ObjectStorageProvider,
  type OrganizationId,
} from '@nennbox/core';

/** One bounded batch per tenant/tick; failed deletion leaves its reference for retry. */
export async function cleanupOrganizationArtifacts(deps: {
  repository: ArtifactCleanupRepository;
  storage: ObjectStorageProvider;
  organizationId: OrganizationId;
  cutoff: Date;
  batchSize?: number;
}) {
  const ctx = { organizationId: deps.organizationId };
  const rows = await deps.repository.listExpired(
    ctx,
    deps.cutoff,
    deps.batchSize ?? 100,
  );
  const failures: unknown[] = [];
  for (const row of rows) {
    try {
      await deps.storage.delete(ctx.organizationId, row.objectId);
      await deps.repository.clearObject(ctx, row.id, row.objectId);
    } catch (error) {
      failures.push(error);
    }
  }
  if (failures.length)
    throw new AggregateError(failures, 'Artifact cleanup failed');
}

export function createArtifactCleanupTask(deps: {
  db: Database;
  storage: ObjectStorageProvider;
  communityOrganizationId?: string;
}) {
  const repository = createArtifactCleanupRepository(deps.db);
  return async () => {
    const tenantIds = deps.communityOrganizationId
      ? [deps.communityOrganizationId]
      : (
          await deps.db.select({ id: organizations.id }).from(organizations)
        ).map((row) => row.id);
    const cutoff = new Date();
    const failures: unknown[] = [];
    for (const tenantId of tenantIds) {
      try {
        await cleanupOrganizationArtifacts({
          repository,
          storage: deps.storage,
          organizationId: organizationId(tenantId),
          cutoff,
        });
      } catch (error) {
        failures.push(error);
      }
    }
    if (failures.length)
      throw new AggregateError(
        failures,
        'Artifact retention failed for some organizations',
      );
  };
}

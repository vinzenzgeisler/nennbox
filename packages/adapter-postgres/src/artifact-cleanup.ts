import { and, eq, isNotNull, lte, sql } from 'drizzle-orm';
import type { ArtifactCleanupRepository } from '@nennbox/core';
import { artifactJobs } from './artifact-job-schema.js';
import type { Database } from './database.js';

export function createArtifactCleanupRepository(
  db: Database,
): ArtifactCleanupRepository {
  return {
    listExpired: async (ctx, cutoff, limit) => {
      if (!Number.isSafeInteger(limit) || limit < 1 || limit > 100)
        throw new Error('Artifact cleanup batch size must be from 1 to 100');
      const rows = await db
        .select({ id: artifactJobs.id, objectId: artifactJobs.objectId })
        .from(artifactJobs)
        .where(
          and(
            eq(artifactJobs.organizationId, ctx.organizationId),
            eq(artifactJobs.status, 'ready'),
            isNotNull(artifactJobs.objectId),
            // Match the download expiry fallback for legacy ready jobs.
            lte(
              sql`coalesce(${artifactJobs.expiresAt}, ${artifactJobs.createdAt} + interval '24 hours')`,
              cutoff,
            ),
          ),
        )
        .orderBy(artifactJobs.createdAt, artifactJobs.id)
        .limit(limit);
      return rows.map((row) => ({ id: row.id, objectId: row.objectId! }));
    },
    clearObject: async (ctx, id, objectId) => {
      // Delete bytes first. A failed DB update retains a retryable reference;
      // idempotent storage deletion also handles an already missing object.
      await db
        .update(artifactJobs)
        .set({
          objectId: null,
          sha256: null,
          contentType: null,
          updatedAt: new Date(),
        })
        .where(
          and(
            eq(artifactJobs.organizationId, ctx.organizationId),
            eq(artifactJobs.id, id),
            eq(artifactJobs.objectId, objectId),
            eq(artifactJobs.status, 'ready'),
          ),
        );
    },
  };
}

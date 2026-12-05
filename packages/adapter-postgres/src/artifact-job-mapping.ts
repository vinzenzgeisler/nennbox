import type { ArtifactJob } from '@nennbox/core';
import { organizationId } from '@nennbox/core';
import type { artifactJobs } from './artifact-job-schema.js';

export const ARTIFACT_EXPIRY_MS = 24 * 60 * 60 * 1000;
export type EnqueueRowResult =
  | { readonly ok: true; readonly row: typeof artifactJobs.$inferSelect }
  | { readonly ok: false; readonly error: 'idempotency-conflict' };

export function enqueueSuccess(
  row: typeof artifactJobs.$inferSelect,
): EnqueueRowResult {
  return { ok: true, row };
}

export function enqueueConflict(): EnqueueRowResult {
  return { ok: false, error: 'idempotency-conflict' };
}

export function toArtifactJob(
  row: typeof artifactJobs.$inferSelect,
): ArtifactJob {
  return {
    ...row,
    organizationId: organizationId(row.organizationId),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    expiresAt:
      row.expiresAt?.toISOString() ??
      (row.status === 'ready'
        ? new Date(row.createdAt.getTime() + ARTIFACT_EXPIRY_MS).toISOString()
        : null),
  };
}

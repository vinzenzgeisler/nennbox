import { drizzle } from 'drizzle-orm/node-postgres';
import type { Pool } from 'pg';
import { describe, expect, it, vi } from 'vitest';
import { organizationId } from '@nennbox/core';
import { createArtifactCleanupRepository } from './artifact-cleanup.js';

const ctx = { organizationId: organizationId('own-tenant') };
const cutoff = new Date('2026-12-03T12:00:00Z');

function fixture(rows: unknown[][] = []) {
  const calls: { sql: string; params: unknown[] }[] = [];
  const query = vi.fn(async (config: { text: string }, params: unknown[]) => {
    calls.push({ sql: config.text, params });
    return { rows };
  });
  const repository = createArtifactCleanupRepository(
    drizzle({ client: { query } as unknown as Pool }),
  );
  return { repository, calls, query };
}

describe('artifact cleanup repository', () => {
  it('bounds selection by tenant, ready status, object reference and inclusive effective expiry (including legacy fallback)', async () => {
    const { repository, calls } = fixture([['job', 'object']]);
    expect(await repository.listExpired(ctx, cutoff, 100)).toEqual([
      { id: 'job', objectId: 'object' },
    ]);
    expect(calls[0]!.params).toEqual(['own-tenant', 'ready', cutoff, 100]);
    expect(calls[0]!.sql).toContain('"artifact_job"."organization_id" = $1');
    expect(calls[0]!.sql).toContain('"artifact_job"."status" = $2');
    expect(calls[0]!.sql).toContain('"artifact_job"."object_id" is not null');
    expect(calls[0]!.sql).toContain(
      'coalesce("artifact_job"."expires_at", "artifact_job"."created_at" + interval \'24 hours\') <= $3',
    );
    expect(calls[0]!.sql).toContain(
      'order by "artifact_job"."created_at", "artifact_job"."id" limit $4',
    );
  });

  it('clears only the same tenant/job/object and preserves expiry, status and audit history', async () => {
    const { repository, calls } = fixture();
    await repository.clearObject(ctx, 'job', 'object');
    expect(calls[0]!.sql).toContain(
      'set "object_id" = $1, "sha256" = $2, "content_type" = $3, "updated_at" = $4',
    );
    expect(calls[0]!.sql).toContain('"artifact_job"."organization_id" = $5');
    expect(calls[0]!.sql).toContain('"artifact_job"."id" = $6');
    expect(calls[0]!.sql).toContain('"artifact_job"."object_id" = $7');
    expect(calls[0]!.sql).toContain('"artifact_job"."status" = $8');
    expect(calls[0]!.params.slice(0, 3)).toEqual([null, null, null]);
    expect(calls[0]!.params.slice(4)).toEqual([
      'own-tenant',
      'job',
      'object',
      'ready',
    ]);
  });

  it('rejects invalid or unbounded batches before database access', async () => {
    const { repository, query } = fixture();
    for (const limit of [0, -1, 101, Infinity, 1.5])
      await expect(repository.listExpired(ctx, cutoff, limit)).rejects.toThrow(
        'batch size',
      );
    expect(query).not.toHaveBeenCalled();
  });
});

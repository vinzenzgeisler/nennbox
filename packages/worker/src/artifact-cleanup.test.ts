import { mkdtemp, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createLocalObjectStorage } from '@nennbox/adapter-local-storage';
import { organizationId, type ArtifactCleanupRepository } from '@nennbox/core';
import type { Database } from '@nennbox/adapter-postgres';
import { cleanupOrganizationArtifacts } from './artifact-cleanup.js';
import { createProductWorker } from './product.js';

const tenant = organizationId('own');
const foreign = organizationId('foreign');
const cutoff = new Date('2026-12-03T12:00:00Z');
const directories: string[] = [];
afterEach(async () => {
  await Promise.all(
    directories
      .splice(0)
      .map((path) => rm(path, { recursive: true, force: true })),
  );
});

describe('artifact retention', () => {
  it('physically deletes expired PDFs in bounded tenant batches, retaining foreign and live objects', async () => {
    const root = await mkdtemp(join(tmpdir(), 'artifact-retention-'));
    directories.push(root);
    const storage = createLocalObjectStorage(root);
    const records = await Promise.all(
      [tenant, tenant, foreign, tenant].map(async (owner, index) => {
        const ref = await storage.put({
          organizationId: owner,
          body: Buffer.from('%PDF-personal-data'),
          contentType: 'application/pdf',
        });
        return {
          id: String(index),
          organizationId: owner,
          objectId: ref.objectId,
          expiresAt: index === 3 ? new Date(cutoff.getTime() + 1) : cutoff,
        };
      }),
    );
    const repository: ArtifactCleanupRepository = {
      listExpired: vi.fn(async (ctx, now, limit) =>
        records
          .filter(
            (row) =>
              row.organizationId === ctx.organizationId &&
              row.expiresAt <= now &&
              row.objectId,
          )
          .slice(0, limit)
          .map((row) => ({ id: row.id, objectId: row.objectId })),
      ),
      clearObject: vi.fn(async (ctx, id, objectId) => {
        expect(await storage.get(ctx.organizationId, objectId)).toBeNull();
        const row = records.find(
          (row) =>
            row.organizationId === ctx.organizationId &&
            row.id === id &&
            row.objectId === objectId,
        );
        if (row) row.objectId = '';
      }),
    };
    const expiredIds = records.slice(0, 2).map((row) => row.objectId);
    await cleanupOrganizationArtifacts({
      repository,
      storage,
      organizationId: tenant,
      cutoff,
      batchSize: 1,
    });
    expect(repository.listExpired).toHaveBeenCalledWith(
      { organizationId: tenant },
      cutoff,
      1,
    );
    expect(repository.clearObject).toHaveBeenCalledTimes(1);
    await expect(
      stat(join(root, 'organization', tenant, expiredIds[0]!)),
    ).rejects.toMatchObject({ code: 'ENOENT' });
    await expect(
      stat(join(root, 'organization', tenant, expiredIds[0]! + '.json')),
    ).rejects.toMatchObject({ code: 'ENOENT' });
    expect(await storage.get(tenant, expiredIds[1]!)).not.toBeNull();
    await cleanupOrganizationArtifacts({
      repository,
      storage,
      organizationId: tenant,
      cutoff,
      batchSize: 100,
    });
    for (const id of expiredIds)
      expect(await storage.get(tenant, id)).toBeNull();
    for (const row of records.slice(2))
      expect(
        await storage.get(row.organizationId, row.objectId),
      ).not.toBeNull();
  });

  it('keeps the DB reference on storage failure and retries safely after a DB failure', async () => {
    const repository: ArtifactCleanupRepository = {
      listExpired: vi.fn(async () => [{ id: 'job', objectId: 'object' }]),
      clearObject: vi
        .fn()
        .mockRejectedValueOnce(new Error('database unavailable'))
        .mockResolvedValue(undefined),
    };
    const storage = {
      delete: vi
        .fn()
        .mockRejectedValueOnce(new Error('storage unavailable'))
        .mockResolvedValue(undefined),
    };
    const deps = {
      repository,
      storage: storage as unknown as Parameters<
        typeof cleanupOrganizationArtifacts
      >[0]['storage'],
      organizationId: tenant,
      cutoff,
    };
    await expect(cleanupOrganizationArtifacts(deps)).rejects.toMatchObject({
      errors: [new Error('storage unavailable')],
    });
    expect(repository.clearObject).not.toHaveBeenCalled();
    await expect(cleanupOrganizationArtifacts(deps)).rejects.toMatchObject({
      errors: [new Error('database unavailable')],
    });
    await cleanupOrganizationArtifacts(deps);
    expect(storage.delete).toHaveBeenCalledTimes(3);
    expect(repository.clearObject).toHaveBeenLastCalledWith(
      { organizationId: tenant },
      'job',
      'object',
    );
  });

  it('registers periodic cleanup only with storage', () => {
    const options = {
      db: {} as Database,
      edition: { deploymentMode: 'community' as const, organizationId: tenant },
    };
    expect(createProductWorker(options).taskList).not.toHaveProperty(
      'artifact_cleanup',
    );
    expect(
      createProductWorker({
        ...options,
        storage: createLocalObjectStorage('/tmp/unused-artifact-retention'),
      }).taskList,
    ).toHaveProperty('artifact_cleanup');
  });
});

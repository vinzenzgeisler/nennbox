import { describe, expect, it, vi } from 'vitest';
import {
  createArtifactCleanupRepository,
  type Database,
} from '@nennbox/adapter-postgres';
import { organizationId, type ObjectStorageProvider } from '@nennbox/core';
import { createArtifactCleanupTask } from './artifact-cleanup.js';

vi.mock('@nennbox/adapter-postgres', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@nennbox/adapter-postgres')>()),
  createArtifactCleanupRepository: vi.fn(),
}));

describe('scheduled artifact retention tenant scope', () => {
  function fixture(failTenant?: string) {
    const from = vi.fn(async () => [{ id: 'own' }, { id: 'foreign' }]);
    const db = { select: vi.fn(() => ({ from })) } as unknown as Database;
    const repository = {
      listExpired: vi.fn(async (ctx: { organizationId: string }) => {
        if (ctx.organizationId === failTenant)
          throw new Error('tenant unavailable');
        return [{ id: 'job', objectId: 'object' }];
      }),
      clearObject: vi.fn(async () => {}),
    };
    vi.mocked(createArtifactCleanupRepository).mockReturnValue(repository);
    const storage = {
      delete: vi.fn(async () => {}),
    } as unknown as ObjectStorageProvider;
    return { db, repository, storage, from };
  }

  it('Community never enumerates or deletes another tenant', async () => {
    const f = fixture();
    await createArtifactCleanupTask({ ...f, communityOrganizationId: 'own' })();
    expect(f.from).not.toHaveBeenCalled();
    expect(f.repository.listExpired).toHaveBeenCalledExactlyOnceWith(
      { organizationId: organizationId('own') },
      expect.any(Date),
      100,
    );
    expect(f.storage.delete).toHaveBeenCalledExactlyOnceWith('own', 'object');
  });

  it('Cloud scopes every batch and storage deletion separately, including inactive tenants needing retention', async () => {
    const f = fixture();
    await createArtifactCleanupTask(f)();
    expect(
      f.repository.listExpired.mock.calls.map(([ctx]) => ctx.organizationId),
    ).toEqual(['own', 'foreign']);
    expect(f.storage.delete).toHaveBeenNthCalledWith(1, 'own', 'object');
    expect(f.storage.delete).toHaveBeenNthCalledWith(2, 'foreign', 'object');
  });

  it('a failing tenant does not prevent retention in other tenants and is reported for retry', async () => {
    const f = fixture('own');
    await expect(createArtifactCleanupTask(f)()).rejects.toThrow(
      'Artifact retention failed',
    );
    expect(f.storage.delete).toHaveBeenCalledExactlyOnceWith(
      'foreign',
      'object',
    );
  });
});

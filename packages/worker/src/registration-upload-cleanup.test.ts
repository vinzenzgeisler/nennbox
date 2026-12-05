import { describe, expect, it, vi } from 'vitest';
import {
  createRegistrationUploadCleanupRepository,
  type Database,
} from '@nennbox/adapter-postgres';
import type { ObjectStorageProvider } from '@nennbox/core';
import { createRegistrationUploadCleanupTask } from './registration-upload-cleanup.js';

vi.mock('@nennbox/adapter-postgres', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@nennbox/adapter-postgres')>()),
  createRegistrationUploadCleanupRepository: vi.fn(),
}));

describe('registration upload and orphaned artifact cleanup claims', () => {
  function fixture(failObject?: string) {
    const pending = ['upload', 'artifact', 'unprocessed'].map((objectId) => ({
      organizationId: 'own',
      objectId,
      claimToken: `token-${objectId}`,
    }));
    const repository = {
      enqueueExpired: vi.fn(async () => 0),
      claimPending: vi.fn(async () => pending),
      complete: vi.fn(async () => {}),
      release: vi.fn(async () => {}),
    };
    vi.mocked(createRegistrationUploadCleanupRepository).mockReturnValue(
      repository,
    );
    const storage = {
      delete: vi.fn(async (_tenant: string, objectId: string) => {
        if (objectId === failObject) throw new Error('storage unavailable');
      }),
    } as unknown as ObjectStorageProvider;
    return {
      repository,
      storage,
      run: createRegistrationUploadCleanupTask({
        db: {} as Database,
        storage,
        communityOrganizationId: 'own',
        retentionDays: 1,
      }),
    };
  }

  it('passes each distinct claim token to completion for uploads and orphaned artifacts', async () => {
    const f = fixture();
    await f.run();
    expect(f.repository.complete.mock.calls).toEqual([
      ['own', 'upload', 'token-upload'],
      ['own', 'artifact', 'token-artifact'],
      ['own', 'unprocessed', 'token-unprocessed'],
    ]);
    expect(f.repository.release).not.toHaveBeenCalled();
  });

  it('releases failed and unprocessed claims with their own tokens', async () => {
    const f = fixture('artifact');
    await expect(f.run()).rejects.toThrow('storage unavailable');
    expect(f.repository.complete.mock.calls).toEqual([
      ['own', 'upload', 'token-upload'],
    ]);
    expect(f.repository.release.mock.calls).toEqual([
      ['own', 'artifact', 'token-artifact'],
      ['own', 'unprocessed', 'token-unprocessed'],
    ]);
  });
});

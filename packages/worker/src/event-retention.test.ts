import { expect, it, vi } from 'vitest';
import type { Database } from '@nennbox/adapter-postgres';
import type { ObjectStorageProvider } from '@nennbox/core';
import { createEventRetentionTask } from './event-retention.js';
const mocks = vi.hoisted(() => ({
  cleanupParticipantAccess: vi.fn(),
  erase: vi.fn(),
  dueEvents: vi.fn(),
  claimObjects: vi.fn(),
  completeObject: vi.fn(),
  releaseObject: vi.fn(),
  expire: vi.fn(),
}));
vi.mock('@nennbox/adapter-postgres', async (original) => ({
  ...(await original<typeof import('@nennbox/adapter-postgres')>()),
  createEventRetentionRepository: () => mocks,
  expireLegalPersonalData: mocks.expire,
}));
it('continues later events and object cleanup when the oldest event fails, then reports the failure', async () => {
  mocks.dueEvents.mockResolvedValue(['broken', 'healthy']);
  mocks.erase
    .mockRejectedValueOnce(new Error('broken event'))
    .mockResolvedValueOnce(null);
  mocks.claimObjects.mockResolvedValue([
    { objectId: 'object', claimToken: 'fence' },
  ]);
  const remove = vi.fn().mockResolvedValue(undefined);
  const task = createEventRetentionTask({
    db: {} as Database,
    communityOrganizationId: 'tenant',
    storage: { delete: remove } as unknown as ObjectStorageProvider,
  });
  await expect(task()).rejects.toMatchObject({
    errors: [expect.objectContaining({ message: 'broken event' })],
  });
  expect(mocks.erase.mock.calls.map((call) => call[1])).toEqual([
    'broken',
    'healthy',
  ]);
  expect(mocks.cleanupParticipantAccess).toHaveBeenCalledWith({
    organizationId: 'tenant',
  });
  expect(remove).toHaveBeenCalledWith('tenant', 'object');
  expect(mocks.completeObject).toHaveBeenCalledWith(
    { organizationId: 'tenant' },
    'object',
    'fence',
  );
});

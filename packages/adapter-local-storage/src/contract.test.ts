import { mkdir, mkdtemp, rm, writeFile, access } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  organizationId,
  ProviderError,
  verifyObjectStorageContract,
} from '@nennbox/core';
import { createLocalObjectStorage } from './index.js';

let root = '';
afterEach(async () => {
  if (root) await rm(root, { recursive: true, force: true });
});
describe('local object storage port contract', () => {
  it('satisfies the shared object storage contract', async () => {
    root = await mkdtemp(join(tmpdir(), 'nennbox-storage-'));
    await verifyObjectStorageContract(createLocalObjectStorage(root));
  });
  it('deletes a reserved partial write even when metadata was never persisted', async () => {
    root = await mkdtemp(join(tmpdir(), 'nennbox-storage-'));
    const org = organizationId('contract_org_a');
    const id = 'c4b98825-b87a-4239-932d-c094576314dc';
    const directory = join(root, 'organization', org);
    await mkdir(directory, { recursive: true });
    const path = join(directory, id);
    await writeFile(path, 'personal export');
    await createLocalObjectStorage(root).delete(org, id);
    await expect(access(path)).rejects.toMatchObject({ code: 'ENOENT' });
  });
  it('rejects a missing root', () =>
    expect(() => createLocalObjectStorage('')).toThrowError(ProviderError));
});

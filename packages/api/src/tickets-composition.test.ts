import { expect, it, vi } from 'vitest';
import type { Database } from '@nennbox/adapter-postgres';
import {
  createRequestContext,
  organizationId,
  permissionsForRole,
} from '@nennbox/core';
import { createProductApi } from './product.js';

vi.mock('@nennbox/adapter-postgres', async (original) => ({
  ...(await original<typeof import('@nennbox/adapter-postgres')>()),
  createMembershipRepository: () => ({
    resolvePermissions: async () => permissionsForRole('office'),
  }),
}));

it('composes the real ticket repository into the product API without optional mail', async () => {
  const execute = vi.fn(async () => ({ rows: [] }));
  const db = { execute } as unknown as Database;
  const context = createRequestContext({
    deploymentMode: 'cloud',
    subject: { issuer: 'test', subject: 'office' },
    organizationId: organizationId('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'),
    permissions: permissionsForRole('office'),
    capabilities: new Set(),
    correlationId: 'composition',
  });
  const app = createProductApi({
    db,
    edition: {
      deploymentMode: 'cloud',
      contexts: { public: async () => context, member: async () => context },
    },
  });
  const response = await app.request('/admin/tickets');
  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({ tickets: [] });
  expect(execute).toHaveBeenCalledOnce();
});

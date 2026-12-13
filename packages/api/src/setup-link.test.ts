import { expect, it, vi } from 'vitest';
import { createApp } from './app.js';
import { testDeps } from './testing.js';
for (const role of ['admin', 'office']) {
  it(`setup mail requires admin: ${role}`, async () => {
    const sendSetupLink = vi.fn(async () => 204);
    const app = createApp(
      testDeps({
        config: { deploymentMode: 'community', organizationId: 'org' },
        organizations: { getById: async () => null },
        events: {
          listByOrganization: async () => [],
          getById: async () => null,
        },
        authenticator: {
          authenticate: async () => ({ issuer: 'test', subject: 'self' }),
        },
        memberships: {
          resolvePermissions: async () => new Set([`role:${role}`]),
        },
        sendSetupLink,
      }),
    );
    const response = await app.request('/admin/setup-link', { method: 'POST' });
    expect(response.status).toBe(role === 'admin' ? 204 : 403);
    expect(sendSetupLink).toHaveBeenCalledTimes(role === 'admin' ? 1 : 0);
  });
}

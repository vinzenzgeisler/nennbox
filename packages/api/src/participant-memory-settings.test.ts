import { describe, expect, it, vi } from 'vitest';
import { permissionsForRole, type RequestContext } from '@nennbox/core';
import { defaultParticipantMemoryRetention } from '@nennbox/contracts';
import { createApp } from './app.js';
import { testDeps } from './testing.js';

const org = '10000000-0000-4000-8000-000000000001';
function fixture(role: 'admin' | 'viewer' | 'cashier' = 'admin') {
  const settings = {
    enabled: false,
    retentionDays: null,
    effectiveRetentionDays: 730,
    bounds: defaultParticipantMemoryRetention,
    storedParticipants: 0,
  };
  const read = vi.fn(async () => settings);
  const configure = vi.fn(async (_ctx: RequestContext, input: unknown) => ({
    ...settings,
    ...(input as object),
    purged: 0,
  }));
  const app = createApp(
    testDeps({
      config: { deploymentMode: 'community', organizationId: org },
      organizations: { getById: async () => null, update: async () => null },
      events: { listByOrganization: async () => [], getById: async () => null },
      authenticator: {
        authenticate: async () => ({
          issuer: 'https://id.test',
          subject: 'admin',
          email: 'admin@example.test',
          emailVerified: true,
        }),
      },
      memberships: { resolvePermissions: async () => permissionsForRole(role) },
      participantMemory: { settings: read, configure } as never,
    }),
  );
  const send = (method: string, body?: unknown) =>
    app.request('/admin/participant-memory', {
      method,
      headers: {
        authorization: 'Bearer test',
        'content-type': 'application/json',
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
  return { send, read, configure };
}
describe('club memory settings API contract', () => {
  it('reads off by default and binds reads and writes to the authenticated tenant', async () => {
    const f = fixture();
    const response = await f.send('GET');
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({
      enabled: false,
      effectiveRetentionDays: 730,
    });
    expect(f.read).toHaveBeenCalledWith(
      expect.objectContaining({ organizationId: org }),
    );
    for (const retentionDays of [365, 1095, null]) {
      expect(
        (await f.send('PUT', { enabled: true, retentionDays })).status,
      ).toBe(200);
      expect(f.configure).toHaveBeenLastCalledWith(
        expect.objectContaining({ organizationId: org }),
        { enabled: true, retentionDays },
      );
    }
  });
  it.each(['viewer', 'cashier'] as const)(
    'rejects %s before reading or writing',
    async (role) => {
      const f = fixture(role);
      expect((await f.send('GET')).status).toBe(403);
      expect((await f.send('PUT', { enabled: true })).status).toBe(403);
      expect(f.read).not.toHaveBeenCalled();
      expect(f.configure).not.toHaveBeenCalled();
    },
  );
  it.each([
    { organizationId: org, enabled: true },
    { enabled: true, healthData: true },
    { retentionDays: 365.5 },
    { enabled: 'yes' },
  ])(
    'refuses tenant/scope overrides and malformed values: %j',
    async (body) => {
      const f = fixture();
      expect((await f.send('PUT', body)).status).toBe(400);
      expect(f.configure).not.toHaveBeenCalled();
    },
  );
});

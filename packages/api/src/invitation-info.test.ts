import { describe, expect, it, vi } from 'vitest';
import type { ObjectStorageProvider, TeamRepository } from '@nennbox/core';
import { createApp } from './app.js';
import { testDeps, testRegistration } from './testing.js';

const token = 'a'.repeat(43);
function fixture() {
  const lookup = vi.fn<TeamRepository['lookup']>().mockResolvedValue(null);
  const consume = vi.fn().mockResolvedValue({ allowed: true, retryAfterMs: 0 });
  const authenticate = vi.fn().mockResolvedValue(null);
  const getObject = vi
    .fn<ObjectStorageProvider['get']>()
    .mockResolvedValue(null);
  const app = createApp(
    testDeps({
      config: {
        deploymentMode: 'community',
        organizationId: '10000000-0000-4000-8000-000000000001',
      },
      organizations: { getById: async () => null, update: async () => null },
      events: { listByOrganization: async () => [], getById: async () => null },
      memberships: { resolvePermissions: async () => new Set() },
      authenticator: { authenticate },
      objectStorage: { get: getObject, put: vi.fn(), delete: vi.fn() },
      team: { lookup } as unknown as TeamRepository,
      publicRegistration: testRegistration({}, { consume }),
    }),
  );
  const post = (body: unknown, peer = true) =>
    app.request(
      '/public/team-invitations/info',
      {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
      },
      peer ? { incoming: { socket: { remoteAddress: '127.0.0.1' } } } : {},
    );
  return { post, lookup, consume, authenticate, getObject };
}
describe('minimal invitation bearer information', () => {
  it('returns identical responses for malformed, unknown and inactive tokens without authentication', async () => {
    const f = fixture();
    for (const body of [
      { token: 'short' },
      { token },
      { token: 'b'.repeat(43) },
      { token, email: 'secret@example.test' },
    ]) {
      const response = await f.post(body);
      expect(response.status).toBe(404);
      expect(await response.json()).toEqual({
        error: 'Invitation unavailable',
      });
      expect(response.headers.get('cache-control')).toContain('no-store');
    }
    expect(f.authenticate).not.toHaveBeenCalled();
    expect(f.lookup).toHaveBeenCalledTimes(2);
    expect(f.consume).toHaveBeenCalledTimes(4);
  });
  it('allowlists only organization, role, inviter and logo, never repository internals', async () => {
    const f = fixture();
    f.lookup.mockResolvedValue({
      organizationName: 'MSC Beispiel',
      role: 'office',
      invitedBy: 'Eva',
      logoObjectId: null,
      eventNames: [],
      email: 'private@example.test',
      tokenHash: 'secret',
    } as never);
    const response = await f.post({ token });
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      organizationName: 'MSC Beispiel',
      role: 'office',
      invitedBy: 'Eva',
      logoUrl: null,
      eventNames: [],
    });
    expect(f.authenticate).not.toHaveBeenCalled();
  });
  it('names only the assigned events of an event-scoped invitation', async () => {
    const f = fixture();
    f.lookup.mockResolvedValue({
      organizationName: 'MSC',
      role: 'office',
      invitedBy: null,
      logoObjectId: null,
      eventNames: ['Frühjahrslauf', 'Herbstlauf'],
    });
    expect(await (await f.post({ token })).json()).toEqual({
      organizationName: 'MSC',
      role: 'office',
      invitedBy: null,
      logoUrl: null,
      eventNames: ['Frühjahrslauf', 'Herbstlauf'],
    });
  });
  it('loads only the tenant-owned referenced raster logo and exposes no storage ID', async () => {
    const f = fixture();
    f.lookup.mockResolvedValue({
      organizationName: 'MSC',
      role: 'viewer',
      invitedBy: null,
      logoObjectId: 'private-object-id',
      eventNames: [],
    });
    f.getObject.mockResolvedValue({
      ref: { contentType: 'image/png' },
      body: new Uint8Array([1, 2, 3]),
    } as never);
    const response = await f.post({ token });
    expect(f.getObject).toHaveBeenCalledWith(
      '10000000-0000-4000-8000-000000000001',
      'private-object-id',
    );
    expect(await response.json()).toEqual({
      organizationName: 'MSC',
      role: 'viewer',
      invitedBy: null,
      logoUrl: 'data:image/png;base64,AQID',
      eventNames: [],
    });
    f.getObject.mockResolvedValue({
      ref: { contentType: 'image/svg+xml' },
      body: new Uint8Array([1]),
    } as never);
    expect((await (await f.post({ token })).json()).logoUrl).toBeNull();
    f.getObject.mockRejectedValue(new Error('private storage detail'));
    expect((await (await f.post({ token })).json()).logoUrl).toBeNull();
  });
  it('charges the client budget before inspecting the token, and fails closed on missing peer', async () => {
    const f = fixture();
    f.consume.mockResolvedValue({ allowed: false, retryAfterMs: 2000 });
    const response = await f.post({ token });
    expect(response.status).toBe(429);
    expect(response.headers.get('retry-after')).toBe('2');
    expect(f.lookup).not.toHaveBeenCalled();
    expect((await f.post({ token }, false)).status).toBe(503);
    expect(f.lookup).not.toHaveBeenCalled();
  });
  it('caps the body without leaking or caching token data', async () => {
    const f = fixture();
    const response = await f.post({ token: 'a'.repeat(2048) });
    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({ error: 'Invitation unavailable' });
    expect(response.headers.get('cache-control')).toContain('no-store');
    expect(f.lookup).not.toHaveBeenCalled();
  });
  it('does not expose provider failures or token-bearing exception messages', async () => {
    const f = fixture();
    f.lookup.mockRejectedValue(new Error(token));
    const response = await f.post({ token });
    expect(response.status).toBe(404);
    expect(await response.text()).not.toContain(token);
  });
});

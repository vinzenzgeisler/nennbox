import { describe, expect, it, vi } from 'vitest';
import type { ParticipantMemoryRepository } from '@nennbox/core';
import { createApp } from './app.js';
import { testDeps, testRegistration } from './testing.js';
import type { RegistrationRateLimiter } from './rate-limit.js';
const org = '10000000-0000-4000-8000-000000000001';
const token = 'b'.repeat(43);
function fixture(limiter?: RegistrationRateLimiter) {
  const memory = {
    session: vi.fn(async () => ({
      organizationId: org,
      email: 'owner@example.test',
    })),
    manage: vi.fn(async () => ({
      consent: {
        granted: false,
        grantedAt: null,
        wordingVersion: 'v1',
        terms: { de: 'Eigener Zweck', en: 'Separate purpose' },
      },
      retentionDays: 730,
      vehicles: [],
    })),
    endSession: vi.fn(async () => {}),
    view: vi.fn(async () => ({
      consent: {
        granted: true,
        grantedAt: '2026-01-01T00:00:00Z',
        wordingVersion: 'v1',
      },
      offer: null,
    })),
  };
  const app = createApp(
    testDeps({
      config: { deploymentMode: 'community', organizationId: org },
      organizations: { getById: async () => null, update: async () => null },
      events: { listByOrganization: async () => [], getById: async () => null },
      publicRegistration: testRegistration({}, limiter),
      participantMemory: memory as unknown as ParticipantMemoryRepository,
    }),
  );
  const send = (
    cookie = true,
    path = '/public/participant-memory/manage',
    origin?: string,
  ) =>
    app.request(
      path,
      {
        method: path.endsWith('logout') ? 'POST' : 'GET',
        headers: {
          ...(cookie ? { cookie: 'participant_memory_session=' + token } : {}),
          ...(origin ? { origin } : {}),
        },
      },
      { incoming: { socket: { remoteAddress: '203.0.113.9' } } },
    );
  return { memory, send };
}
describe('participant memory management API', () => {
  it('does not expose a private earlier consent when no public offer is usable', async () => {
    const f = fixture();
    const response = await f.send(
      true,
      '/public/participant-memory?eventSlug=race',
    );
    expect(await response.json()).toMatchObject({
      consent: { granted: false, grantedAt: null },
      offer: null,
    });
    expect(f.memory.view).toHaveBeenCalledOnce();
  });
  it('requires its own scoped session; no event or portal cookie grants access', async () => {
    const f = fixture();
    expect((await f.send(false)).status).toBe(404);
    expect(f.memory.session).not.toHaveBeenCalled();
    const response = await f.send();
    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toBe('private, no-store');
    expect(await response.json()).toMatchObject({
      vehicles: [],
      retentionDays: 730,
    });
    expect(f.memory.manage).toHaveBeenCalledWith(
      expect.objectContaining({ organizationId: org }),
      { organizationId: org, email: 'owner@example.test' },
    );
  });
  it('rejects a repository identity of another organization before management', async () => {
    const f = fixture();
    f.memory.session.mockResolvedValueOnce({
      organizationId: 'other',
      email: 'owner@example.test',
    });
    expect((await f.send()).status).toBe(404);
    expect(f.memory.manage).not.toHaveBeenCalled();
  });
  it('fails closed on limiter outage and returns retry metadata on exhaustion', async () => {
    const failing = fixture({
      consume: async () => {
        throw new Error('offline');
      },
    });
    expect((await failing.send()).status).toBe(503);
    expect(failing.memory.session).not.toHaveBeenCalled();
    const limited = fixture();
    for (let i = 0; i < 30; i++)
      expect((await limited.send()).status).toBe(200);
    const response = await limited.send();
    expect(response.status).toBe(429);
    expect(response.headers.get('retry-after')).toBeTruthy();
  });
  it('does not allow a cross-origin logout to revoke a session', async () => {
    const f = fixture();
    expect(
      (
        await f.send(
          true,
          '/public/participant-memory/logout',
          'https://evil.test',
        )
      ).status,
    ).toBe(404);
    expect(f.memory.endSession).not.toHaveBeenCalled();
  });
});

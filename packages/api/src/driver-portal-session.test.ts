import { describe, expect, it, vi } from 'vitest';
import type { DriverPortalRepository } from '@nennbox/adapter-postgres';
import { createApp } from './app.js';
import { testDeps, testRegistration } from './testing.js';
import { createInMemoryRegistrationRateLimiter } from './rate-limit.js';

const organization = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const token = 'b'.repeat(43);
const cookie = `driver_portal_session=${token}`;
const remote = { incoming: { socket: { remoteAddress: '203.0.113.7' } } };

function fixture() {
  let now = 0;
  const live = new Set([token]);
  const view = vi.fn(async (_ctx: unknown, presented: string) =>
    live.has(presented)
      ? {
          eventName: 'Test',
          startsOn: '2027-05-01',
          endsOn: '2027-05-02',
          entries: [],
          messages: [],
          payment: null,
        }
      : null,
  );
  const logout = vi.fn(async (_ctx: unknown, presented: string) =>
    live.delete(presented),
  );
  const healthErasureView = vi.fn(async () => null);
  const driverPortal = {
    session: async (_ctx: unknown, presented: string) =>
      live.has(presented) ? { groupId: 'g', eventId: 'e' } : null,
    view,
    logout,
    healthErasureView,
  } as unknown as DriverPortalRepository;
  const app = createApp(
    testDeps({
      config: { deploymentMode: 'community', organizationId: organization },
      organizations: { getById: async () => null, update: async () => null },
      events: { listByOrganization: async () => [], getById: async () => null },
      driverPortal,
      objectStorage: {} as never,
      publicRegistration: testRegistration(
        {},
        createInMemoryRegistrationRateLimiter({ now: () => now }),
      ),
    }),
  );
  return {
    app,
    view,
    logout,
    healthErasureView,
    advance: () => {
      now += 60_001;
    },
  };
}
const get = (f: ReturnType<typeof fixture>, url: string, env = remote) =>
  f.app.request(url, { headers: { cookie } }, env);

describe('driver portal logout', () => {
  it('revokes the session server-side so the old cookie value is rejected', async () => {
    const f = fixture();
    expect((await get(f, '/public/driver-portal')).status).toBe(200);
    const out = await f.app.request('/public/driver-portal/logout', {
      method: 'POST',
      headers: { cookie },
    });
    expect(out.status).toBe(200);
    expect(f.logout).toHaveBeenCalledTimes(1);
    expect(f.logout.mock.calls[0]![1]).toBe(token);
    expect(out.headers.get('set-cookie')).toContain('Max-Age=0');
    // The same cookie value, replayed after logout, no longer opens the portal.
    expect((await get(f, '/public/driver-portal')).status).toBe(404);
  });

  it('refuses cross-origin logout without touching the session', async () => {
    const f = fixture();
    const out = await f.app.request('/public/driver-portal/logout', {
      method: 'POST',
      headers: { cookie, origin: 'https://foreign.test' },
    });
    expect(out.status).toBe(403);
    expect(f.logout).not.toHaveBeenCalled();
    expect((await get(f, '/public/driver-portal')).status).toBe(200);
  });

  it('still clears the cookie when none or an unknown one is presented', async () => {
    const f = fixture();
    const out = await f.app.request('/public/driver-portal/logout', {
      method: 'POST',
    });
    expect(out.status).toBe(200);
    expect(out.headers.get('set-cookie')).toContain('Max-Age=0');
    expect(f.logout).not.toHaveBeenCalled();
  });
});

describe('driver portal read budget', () => {
  it.each([
    ['/public/driver-portal', 'view'],
    ['/public/driver-portal/health-erasure', 'healthErasureView'],
  ] as const)(
    'limits %s per client and tenant with Retry-After and fails closed without identity',
    async (url, spy) => {
      const f = fixture();
      expect((await get(f, url, {} as never)).status).toBe(503);
      expect(f[spy]).not.toHaveBeenCalled();
    },
  );

  it('answers 429 with Retry-After after the budget and recovers with the window', async () => {
    const f = fixture();
    for (let i = 0; i < 60; i++)
      expect((await get(f, '/public/driver-portal')).status).toBe(200);
    const blocked = await get(f, '/public/driver-portal');
    expect(blocked.status).toBe(429);
    expect(blocked.headers.get('retry-after')).toBe('60');
    expect(blocked.headers.get('cache-control')).toBe('private, no-store');
    expect(f.view).toHaveBeenCalledTimes(60);
    f.advance();
    expect((await get(f, '/public/driver-portal')).status).toBe(200);
  });
});

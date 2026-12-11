import { describe, expect, it, vi } from 'vitest';
import type { DriverPortalRepository } from '@nennbox/adapter-postgres';
import { staticCanonicalOrigin } from '@nennbox/core';
import { createApp } from './app.js';
import { testDeps, testRegistration } from './testing.js';

const organization = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const token = 'a'.repeat(43);
const remote = { incoming: { socket: { remoteAddress: '203.0.113.7' } } };

function fixture(
  sessionRenewal: { maxAgeSeconds: number } | null,
  canonical = false,
) {
  const view = vi.fn(async () => ({
    eventName: 'Bergpreis',
    entries: [],
    payment: null,
    sessionRenewal,
  }));
  const app = createApp(
    testDeps({
      config: { deploymentMode: 'community', organizationId: organization },
      organizations: { getById: async () => null, update: async () => null },
      events: { listByOrganization: async () => [], getById: async () => null },
      driverPortal: { view } as unknown as DriverPortalRepository,
      objectStorage: {} as never,
      ...(canonical
        ? { canonicalOrigin: staticCanonicalOrigin('https://nennbox.example') }
        : {}),
      publicRegistration: testRegistration({}),
    }),
  );
  const get = () =>
    app.request(
      canonical
        ? 'https://nennbox.example/public/driver-portal'
        : '/public/driver-portal',
      { headers: { cookie: `driver_portal_session=${token}` } },
      remote,
    );
  return { get, view };
}

/** Review finding P1-4 (PR #306): the cookie slides with the server-side session. */
describe('sliding portal session cookie (#291)', () => {
  it('renews the cookie with the full lifetime and the login attributes when the session slid', async () => {
    const f = fixture({ maxAgeSeconds: 2_592_000 });
    const response = await f.get();
    expect(response.status).toBe(200);
    const cookie = response.headers.get('set-cookie') ?? '';
    expect(cookie).toContain(`driver_portal_session=${token}`);
    expect(cookie).toContain('Max-Age=2592000');
    expect(cookie).toContain('HttpOnly');
    expect(cookie).toContain('SameSite=Strict');
    expect(cookie).toContain('Path=/public/driver-portal');
  });

  it('keeps Secure on the renewed cookie behind https', async () => {
    const f = fixture({ maxAgeSeconds: 2_592_000 }, true);
    const response = await f.get();
    expect(response.headers.get('set-cookie')).toContain('; Secure');
  });

  it('sets no cookie when the session did not slide (at most one renewal per day)', async () => {
    const f = fixture(null);
    const response = await f.get();
    expect(response.status).toBe(200);
    expect(response.headers.get('set-cookie')).toBeNull();
  });

  it('never leaks the renewal bookkeeping into the answer', async () => {
    const f = fixture({ maxAgeSeconds: 2_592_000 });
    const body = (await (await f.get()).json()) as Record<string, unknown>;
    expect(body).not.toHaveProperty('sessionRenewal');
    expect(body).toHaveProperty('eventName', 'Bergpreis');
  });
});

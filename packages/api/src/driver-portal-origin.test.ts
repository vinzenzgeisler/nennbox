import { describe, expect, it, vi } from 'vitest';
import type { DriverPortalRepository } from '@nennbox/adapter-postgres';
import { staticCanonicalOrigin } from '@nennbox/core';
import { createApp } from './app.js';
import { testDeps, testRegistration } from './testing.js';

const organization = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const linkToken = 'c'.repeat(43);
const proxy = '172.29.88.10';
const url = 'http://nennbox.example';

/** Caddy-like deployment: TLS ends at the proxy, which forwards plain HTTP to the API. */
function fixture(options: { canonical: boolean; trusted: boolean }) {
  const redeem = vi.fn(async () => 'd'.repeat(43));
  const request = vi.fn(async () => undefined);
  const driverPortal = { redeem, request } as unknown as DriverPortalRepository;
  const app = createApp(
    testDeps({
      config: {
        deploymentMode: 'community',
        organizationId: organization,
        ...(options.trusted ? { TRUSTED_PROXIES: [`${proxy}/32`] } : {}),
      },
      organizations: { getById: async () => null, update: async () => null },
      events: { listByOrganization: async () => [], getById: async () => null },
      driverPortal,
      objectStorage: {} as never,
      ...(options.canonical
        ? { canonicalOrigin: staticCanonicalOrigin('https://nennbox.example') }
        : {}),
      publicRegistration: testRegistration({}),
    }),
  );
  const post = (
    path: string,
    body: unknown,
    headers: Record<string, string>,
    remoteAddress = proxy,
  ) =>
    app.request(
      `${url}${path}`,
      {
        method: 'POST',
        headers: { 'content-type': 'application/json', ...headers },
        body: JSON.stringify(body),
      },
      { incoming: { socket: { remoteAddress } } },
    );
  return { post, redeem, request };
}
const browser = { origin: 'https://nennbox.example' };
const forwarded = {
  'x-forwarded-proto': 'https',
  'x-forwarded-host': 'nennbox.example',
};

describe('driver portal behind a TLS-terminating proxy', () => {
  it.each([
    [
      'canonical origin configured',
      { canonical: true, trusted: true },
      forwarded,
    ],
    [
      'canonical origin, no forwarded headers',
      { canonical: true, trusted: false },
      {},
    ],
    [
      'trusted proxy forwarding https, no canonical origin',
      { canonical: false, trusted: true },
      forwarded,
    ],
  ])(
    'redeems a personal link from an https browser: %s',
    async (_name, options, extra) => {
      const f = fixture(options);
      const res = await f.post(
        '/public/driver-portal/redeem',
        { token: linkToken },
        { ...browser, ...extra },
      );
      expect(res.status).toBe(200);
      expect(f.redeem).toHaveBeenCalledTimes(1);
      const cookie = res.headers.get('set-cookie') ?? '';
      expect(cookie).toContain('HttpOnly');
      expect(cookie).toContain('SameSite=Strict');
      expect(cookie).toContain('; Secure');
    },
  );

  it('answers the link request for an https browser origin', async () => {
    const f = fixture({ canonical: true, trusted: true });
    const res = await f.post(
      '/public/driver-portal/request',
      { eventSlug: 'event', email: 'a@example.org' },
      { ...browser, ...forwarded },
    );
    expect(res.status).toBe(200);
    expect(f.request).toHaveBeenCalledTimes(1);
  });

  it('still refuses a foreign origin and never consumes the link', async () => {
    const f = fixture({ canonical: true, trusted: true });
    const res = await f.post(
      '/public/driver-portal/redeem',
      { token: linkToken },
      { origin: 'https://evil.example', ...forwarded },
    );
    expect(res.status).toBe(404);
    expect(f.redeem).not.toHaveBeenCalled();
  });

  it('does not trust a spoofed X-Forwarded-Proto from an untrusted peer', async () => {
    const f = fixture({ canonical: false, trusted: true });
    const res = await f.post(
      '/public/driver-portal/redeem',
      { token: linkToken },
      { ...browser, ...forwarded },
      '203.0.113.7',
    );
    expect(res.status).toBe(404);
    expect(f.redeem).not.toHaveBeenCalled();
  });

  it('without canonical origin and trusted proxies the https origin is refused (documented requirement)', async () => {
    const f = fixture({ canonical: false, trusted: false });
    const res = await f.post(
      '/public/driver-portal/redeem',
      { token: linkToken },
      { ...browser, ...forwarded },
    );
    expect(res.status).toBe(404);
  });
});

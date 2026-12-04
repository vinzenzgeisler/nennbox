import { describe, expect, it } from 'vitest';
import { staticCanonicalOrigin } from '@nennbox/core';
import { createOriginGuard, deriveRequestOrigin } from './origin-guard.js';
import { compileTrustedProxyList } from './rate-limit.js';

const proxy = '172.29.88.10';
const peer = (remoteAddress?: string) => ({
  incoming: { socket: { remoteAddress } },
});
const ctx = (
  headers: Record<string, string>,
  remoteAddress?: string,
  url = 'http://nennbox.example/public/driver-portal/redeem',
) => ({
  req: { raw: new Request(url, { method: 'POST', headers }) },
  env: peer(remoteAddress),
});
const forwarded = {
  'x-forwarded-proto': 'https',
  'x-forwarded-host': 'nennbox.example',
};

describe('origin guard with a canonical origin (production, Docker)', () => {
  const guard = createOriginGuard({
    trustedProxies: [`${proxy}/32`],
    canonicalOrigin: staticCanonicalOrigin('https://nennbox.example'),
    resolveTenant: async () => ({
      deploymentMode: 'community',
      organizationId: 'org' as never,
    }),
  });

  it('accepts the https browser origin although the proxy forwards plain http', async () => {
    expect(
      await guard.sameOrigin(
        ctx({ origin: 'https://nennbox.example' }, '203.0.113.7'),
      ),
    ).toBe(true);
    expect(
      await guard.sameOrigin(
        ctx({ origin: 'https://nennbox.example', ...forwarded }, proxy),
      ),
    ).toBe(true);
  });

  it('marks cookies Secure from the canonical https origin', async () => {
    expect(await guard.isSecure(ctx({}, '203.0.113.7'))).toBe(true);
  });

  it('rejects a foreign host, the plain-http variant, a port and null', async () => {
    for (const origin of [
      'https://evil.example',
      'http://nennbox.example',
      'https://nennbox.example:8443',
      'https://nennbox.example.evil.test',
      'null',
      '',
    ])
      expect(await guard.sameOrigin(ctx({ origin }, proxy)), origin).toBe(
        false,
      );
  });

  it('does not let forwarded headers redefine the canonical origin', async () => {
    expect(
      await guard.sameOrigin(
        ctx(
          {
            origin: 'https://evil.example',
            'x-forwarded-proto': 'https',
            'x-forwarded-host': 'evil.example',
          },
          proxy,
        ),
      ),
    ).toBe(false);
  });

  it('keeps accepting requests without an Origin header', async () => {
    expect(await guard.sameOrigin(ctx({}, '203.0.113.7'))).toBe(true);
  });
});

describe('origin guard without a canonical origin', () => {
  const guard = createOriginGuard({ trustedProxies: [`${proxy}/32`] });

  it('honours X-Forwarded-Proto/-Host from a trusted proxy', async () => {
    const c = ctx({ origin: 'https://nennbox.example', ...forwarded }, proxy);
    expect(guard.requestOrigin(c)).toBe('https://nennbox.example');
    expect(await guard.sameOrigin(c)).toBe(true);
    expect(await guard.isSecure(c)).toBe(true);
  });

  it('also accepts the IPv4-mapped form of the trusted proxy address', async () => {
    expect(
      await guard.sameOrigin(
        ctx(
          { origin: 'https://nennbox.example', ...forwarded },
          `::ffff:${proxy}`,
        ),
      ),
    ).toBe(true);
  });

  it('ignores spoofed forwarded headers from an untrusted peer', async () => {
    const c = ctx(
      { origin: 'https://nennbox.example', ...forwarded },
      '203.0.113.7',
    );
    expect(guard.requestOrigin(c)).toBe('http://nennbox.example');
    expect(await guard.sameOrigin(c)).toBe(false);
    expect(await guard.isSecure(c)).toBe(false);
  });

  it('ignores forwarded headers when the peer address is unknown', async () => {
    expect(
      await guard.sameOrigin(
        ctx({ origin: 'https://nennbox.example', ...forwarded }),
      ),
    ).toBe(false);
  });

  it('rejects a wrong host even from a trusted proxy', async () => {
    expect(
      await guard.sameOrigin(
        ctx({ origin: 'https://evil.example', ...forwarded }, proxy),
      ),
    ).toBe(false);
  });

  it('compares the request itself when nothing is forwarded', async () => {
    expect(
      await guard.sameOrigin(
        ctx({ origin: 'http://nennbox.example' }, '203.0.113.7'),
      ),
    ).toBe(true);
    expect(
      await guard.sameOrigin(
        ctx({ origin: 'https://nennbox.example' }, '203.0.113.7'),
      ),
    ).toBe(false);
  });

  it('rejects null and accepts an absent Origin header', async () => {
    expect(await guard.sameOrigin(ctx({ origin: 'null' }, proxy))).toBe(false);
    expect(await guard.sameOrigin(ctx({}, proxy))).toBe(true);
  });

  it('uses the last forwarded value, the one the closest trusted proxy set', () => {
    const trusted = compileTrustedProxyList([`${proxy}/32`]);
    expect(
      deriveRequestOrigin(
        ctx(
          {
            'x-forwarded-proto': 'http, https',
            'x-forwarded-host': 'spoofed.example, nennbox.example',
          },
          proxy,
        ),
        trusted,
      ),
    ).toBe('https://nennbox.example');
  });

  it('fails closed on malformed forwarded values from a trusted proxy', () => {
    const trusted = compileTrustedProxyList([`${proxy}/32`]);
    for (const headers of [
      { 'x-forwarded-proto': 'javascript' },
      { 'x-forwarded-host': 'a.example/path' },
      { 'x-forwarded-host': 'user@a.example' },
      { 'x-forwarded-host': 'a b.example' },
    ])
      expect(deriveRequestOrigin(ctx(headers, proxy), trusted)).toBeNull();
  });
});

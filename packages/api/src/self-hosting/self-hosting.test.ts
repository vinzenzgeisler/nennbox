import { describe, expect, it, vi } from 'vitest';
import { createApp } from '../index.js';
import { organizationId } from '@nennbox/core';
import { testDeps } from '../testing.js';
import type { ApiDeps, SelfHostingDeps } from '../types.js';
import { checkDomain, type DomainProbe } from './domain-check.js';
import { classifySmtpError, runSmtpTest } from './smtp-test.js';

const orgId = '10000000-0000-4000-8000-000000000001';
const org = {
  id: organizationId(orgId),
  slug: 'demo',
  name: 'Demo',
  status: 'active' as const,
  contactEmail: null,
  websiteUrl: null,
  imprintUrl: null,
  privacyUrl: null,
  timezone: 'UTC',
  locale: 'de',
  currency: 'EUR',
};

function api(
  selfHosting: SelfHostingDeps,
  permissions: string[] = ['organization:update'],
): ApiDeps {
  return {
    ...testDeps({
      config: { deploymentMode: 'community', organizationId: orgId },
      organizations: { getById: async () => org, update: async () => org },
      events: {
        listByOrganization: async () => [],
        getById: async () => null,
      },
      authenticator: {
        authenticate: async () => ({ issuer: 'test', subject: 'user' }),
      },
      memberships: { resolvePermissions: async () => new Set(permissions) },
    }),
    selfHosting,
  };
}

const post = (app: ReturnType<typeof createApp>, path: string, body: unknown) =>
  app.request(path, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });

describe('classifySmtpError', () => {
  const wrapped = (cause: object) =>
    Object.assign(new Error('Mail delivery failed'), { cause });
  it.each([
    [{ code: 'ENOTFOUND' }, 'host_not_found'],
    [{ code: 'ECONNREFUSED' }, 'connection_refused'],
    [{ code: 'ETIMEDOUT' }, 'timeout'],
    [{ code: 'EAUTH', responseCode: 535 }, 'auth'],
    [{ code: 'ESOCKET', message: 'error:wrong version number' }, 'tls'],
    [{ code: 'EENVELOPE', command: 'MAIL FROM' }, 'sender_rejected'],
    [{ code: 'EENVELOPE', command: 'RCPT TO' }, 'recipient_rejected'],
    [{ code: 'EMESSAGE', responseCode: 553 }, 'sender_rejected'],
    [{ code: 'WEIRD' }, 'unknown'],
  ])('maps %j to %s', (cause, expected) => {
    expect(classifySmtpError(wrapped(cause))).toBe(expected);
  });

  it('never returns more than a short reply text', async () => {
    const result = await runSmtpTest(
      {
        send: async () => {
          throw wrapped({ code: 'EAUTH', response: `535 ${'x'.repeat(500)}` });
        },
      },
      { to: 'a@b.de', locale: 'de' },
    );
    expect(result).toMatchObject({ ok: false, code: 'auth' });
    expect(result.ok ? 0 : (result.detail ?? '').length).toBeLessThanOrEqual(
      200,
    );
  });
});

describe('POST /admin/setup/mail-test', () => {
  it('reports success and passes the recipient to the sender', async () => {
    const sent: unknown[] = [];
    const app = createApp(
      api({
        instanceId: 'i',
        mailTest: { send: async (input) => void sent.push(input) },
      }),
    );
    const response = await post(app, '/admin/setup/mail-test', {
      to: 'admin@verein.de',
      locale: 'en',
    });
    expect(await response.json()).toEqual({ ok: true });
    expect(sent).toEqual([{ to: 'admin@verein.de', locale: 'en' }]);
  });

  it('turns a transport failure into a stable code', async () => {
    const app = createApp(
      api({
        instanceId: 'i',
        mailTest: {
          send: async () => {
            throw Object.assign(new Error('x'), { code: 'ECONNREFUSED' });
          },
        },
      }),
    );
    const response = await post(app, '/admin/setup/mail-test', {
      to: 'admin@verein.de',
    });
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({
      ok: false,
      code: 'connection_refused',
    });
  });

  it('requires the organization permission and a valid address', async () => {
    const mailTest = { send: async () => undefined };
    const denied = createApp(
      api({ instanceId: 'i', mailTest }, ['role:viewer']),
    );
    expect(
      (await post(denied, '/admin/setup/mail-test', { to: 'a@b.de' })).status,
    ).toBe(403);
    const app = createApp(api({ instanceId: 'i', mailTest }));
    expect(
      (await post(app, '/admin/setup/mail-test', { to: 'nope' })).status,
    ).toBe(400);
  });

  it('limits how many real mails one minute may send', async () => {
    const app = createApp(
      api({ instanceId: 'i', mailTest: { send: async () => undefined } }),
    );
    const statuses: number[] = [];
    for (let i = 0; i < 8; i += 1)
      statuses.push(
        (await post(app, '/admin/setup/mail-test', { to: 'a@b.de' })).status,
      );
    expect(statuses.filter((status) => status === 429)).toHaveLength(2);
  });
});

describe('GET /admin/domain and /health/instance', () => {
  it('answers the instance identity without authentication', async () => {
    const app = createApp(api({ instanceId: 'abc' }, []));
    expect(await (await app.request('/health/instance')).json()).toEqual({
      instanceId: 'abc',
    });
  });

  it('coalesces requests and caches domain diagnostics for thirty seconds', async () => {
    vi.useFakeTimers();
    try {
      const resolve4 = vi.fn(async () => ['203.0.113.1']);
      const app = createApp(
        api({
          instanceId: 'me',
          domain: 'club.test',
          resolver: { resolve4, resolve6: async () => [] },
          probe: {
            instance: async () => ({ kind: 'answered', instanceId: 'me' }),
            certificate: async () => ({ error: 'test' }),
          },
        }),
      );
      const results = await Promise.all([
        app.request('/admin/domain'),
        app.request('/admin/domain'),
      ]);
      expect(results.map((r) => r.status)).toEqual([200, 200]);
      expect(resolve4).toHaveBeenCalledTimes(1);
      await app.request('/admin/domain');
      expect(resolve4).toHaveBeenCalledTimes(1);
      await vi.advanceTimersByTimeAsync(30_001);
      await app.request('/admin/domain');
      expect(resolve4).toHaveBeenCalledTimes(2);
    } finally {
      vi.useRealTimers();
    }
  });

  it('hides the domain status from non-admins', async () => {
    const app = createApp(api({ instanceId: 'abc', domain: 'x.de' }, []));
    expect((await app.request('/admin/domain')).status).toBe(403);
  });
});

describe('checkDomain', () => {
  const probe = (instanceId: string | null): DomainProbe => ({
    instance: async () => ({ kind: 'answered', instanceId }),
    certificate: async () => ({
      trusted: true,
      issuer: "Let's Encrypt",
      validTo: '2027-01-01T00:00:00.000Z',
      reason: null,
    }),
  });
  const resolver = (a: string[], aaaa: string[] = []) => ({
    resolve4: async () => {
      if (!a.length) throw new Error('ENODATA');
      return a;
    },
    resolve6: async () => {
      if (!aaaa.length) throw new Error('ENODATA');
      return aaaa;
    },
  });
  const base = {
    domain: 'verein.example',
    canonicalBaseUrl: 'https://verein.example',
    instanceId: 'me',
    serverAddresses: [] as string[],
  };

  it('bounds unresponsive DNS lookups', async () => {
    vi.useFakeTimers();
    try {
      const result = checkDomain({
        ...base,
        resolver: {
          resolve4: () => new Promise(() => {}),
          resolve6: () => new Promise(() => {}),
        },
      });
      await vi.advanceTimersByTimeAsync(3000);
      expect(await result).toMatchObject({
        dns: { status: 'unresolved' },
        reachability: { status: 'skipped' },
      });
    } finally {
      vi.useRealTimers();
    }
  });

  it('confirms a domain that leads to this very installation', async () => {
    const status = await checkDomain({
      ...base,
      resolver: resolver(['203.0.113.7']),
      probe: probe('me'),
    });
    expect(status).toMatchObject({
      canonicalMatches: true,
      pointsHere: 'yes',
      dns: { status: 'resolved', a: ['203.0.113.7'] },
      certificate: { status: 'valid' },
    });
  });

  it('says so when the domain leads to another server', async () => {
    const status = await checkDomain({
      ...base,
      resolver: resolver(['198.51.100.1']),
      probe: probe('someone-else'),
    });
    expect(status.pointsHere).toBe('no');
    expect(status.reachability.status).toBe('other_server');
  });

  it('stops early when there is no DNS record at all', async () => {
    const status = await checkDomain({ ...base, resolver: resolver([]) });
    expect(status).toMatchObject({
      dns: { status: 'unresolved' },
      pointsHere: 'no',
      certificate: { status: 'skipped' },
    });
  });

  it('compares resolved addresses with the configured server address', async () => {
    const status = await checkDomain({
      ...base,
      serverAddresses: ['203.0.113.7'],
      resolver: resolver(['198.51.100.1']),
      probe: {
        instance: async () => ({ kind: 'unreachable', reason: 'ECONNREFUSED' }),
        certificate: async () => ({ error: 'ECONNREFUSED' }),
      },
    });
    expect(status.addressMatch).toBe('no');
    expect(status.pointsHere).toBe('no');
    expect(status.certificate).toEqual({
      status: 'missing',
      reason: 'ECONNREFUSED',
    });
  });

  it('flags a canonical address that does not match the domain', async () => {
    const status = await checkDomain({
      ...base,
      canonicalBaseUrl: 'https://other.example',
      resolver: resolver(['203.0.113.7']),
      probe: probe('me'),
    });
    expect(status.canonicalMatches).toBe(false);
  });

  it('treats localhost as local and does not query DNS', async () => {
    const status = await checkDomain({
      ...base,
      domain: 'localhost',
      canonicalBaseUrl: 'https://localhost',
      probe: probe('me'),
    });
    expect(status.local).toBe(true);
    expect(status.dns.status).toBe('skipped');
  });
});

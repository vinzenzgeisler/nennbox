import { describe, expect, it, vi } from 'vitest';
import { createStaffEmailCodeCrypto } from '@nennbox/adapter-postgres';
import { createApp } from './app.js';
import { testDeps } from './testing.js';
import { createInMemoryRegistrationRateLimiter } from './rate-limit.js';
import { digestStaffToken } from './staff-auth.js';
import type { StaffEmailCodeHttp } from './staff-auth.js';

const token = 'a'.repeat(43),
  email = 'staff@example.test';
function fixture() {
  const account = {
    id: '20000000-0000-4000-8000-000000000001',
    email,
    emailVerified: true as const,
    displayName: 'Staff',
    locale: 'de',
    status: 'active' as const,
  };
  const now = new Date();
  const staff: StaffEmailCodeHttp = {
    canonicalOrigin: 'https://app.test',
    clientKey: () => 'b'.repeat(64),
    now: () => now,
    admission: createInMemoryRegistrationRateLimiter(),
    service: {
      request: vi.fn(async () => ({ status: 'accepted' as const })),
      redeem: vi.fn(async () => ({
        status: 'authenticated' as const,
        account,
      })),
    },
    sessions: {
      authenticate: vi.fn(async () => account),
      create: vi.fn(async ({ tokenHash }) => ({
        id: 'session',
        accountId: account.id,
        tokenHash,
        createdAt: now,
        lastSeenAt: now,
        revokedAt: null,
      })),
      rotate: vi.fn(async () => null),
      revoke: vi.fn(async () => {}),
      revokeAll: vi.fn(async () => {}),
      revokeToken: vi.fn(async () => {}),
      listActive: vi.fn(async () => []),
      revokeOthers: vi.fn(async () => {}),
    },
  };
  const memberships = {
    resolvePermissions: vi.fn(async () => new Set(['role:viewer'])),
  };
  const deps = testDeps({
    config: {
      deploymentMode: 'community',
      organizationId: '10000000-0000-4000-8000-000000000001',
    },
    organizations: { getById: async () => null, update: async () => null },
    events: { listByOrganization: async () => [], getById: async () => null },
    staffEmailCode: staff,
    memberships,
  });
  const app = createApp(deps);
  const post = (
    path: string,
    origin: string | null = 'https://app.test',
    body: unknown = { email, code: '123456' },
    cookie = '',
  ) =>
    app.request(
      path,
      {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          ...(origin ? { origin } : {}),
          ...(cookie ? { cookie } : {}),
        },
        body: JSON.stringify(body),
      },
      { incoming: { socket: { remoteAddress: '127.0.0.1' } } },
    );
  return { app, staff, post, deps, memberships };
}
it('authenticates passkeys with the real IP-only client key without treating credential IDs as IPs', async () => {
  const f = fixture();
  const clientKey = createStaffEmailCodeCrypto('a'.repeat(64)).clientKey;
  f.staff.clientKey = vi.fn(clientKey);
  const verifyAuthentication = vi.fn(async () => ({
    status: 'authenticated' as const,
    accountId: 'account',
    sessionId: 'device',
  }));
  f.staff.passkeys = {
    service: { verifyAuthentication },
    store: {},
  } as unknown as NonNullable<StaffEmailCodeHttp['passkeys']>;
  const app = createApp(f.deps);
  const response = await app.request(
    '/auth/passkeys/authenticate/verify',
    {
      method: 'POST',
      headers: {
        origin: 'https://app.test',
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        challengeToken: token,
        response: { id: 'credential-id' },
      }),
    },
    { incoming: { socket: { remoteAddress: '127.0.0.1' } } },
  );
  expect(response.status).toBe(204);
  expect(verifyAuthentication).toHaveBeenCalledOnce();
  expect(f.staff.clientKey).toHaveBeenCalledExactlyOnceWith('127.0.0.1');
  expect(response.headers.get('set-cookie')).toContain(
    '__Host-nennbox-session=',
  );
});

describe('staff email-code HTTP boundary', () => {
  it('is absent unless explicitly configured and rejects unsafe composition', () => {
    const f = fixture();
    delete f.deps.staffEmailCode;
    expect(createApp(f.deps)).toBeDefined();
    f.deps.staffEmailCode = { ...f.staff, canonicalOrigin: 'http://app.test' };
    expect(() => createApp(f.deps)).toThrow(/HTTPS/);
  });
  it.each([null, 'null', 'https://foreign.test', 'https://app.test/'])(
    'rejects origin %s before touching auth storage',
    async (origin) => {
      const f = fixture();
      expect((await f.post('/auth/email-code/request', origin)).status).toBe(
        403,
      );
      expect(f.staff.service.request).not.toHaveBeenCalled();
    },
  );
  it('never distinguishes unknown addresses in request responses', async () => {
    const f = fixture();
    for (const address of [email, 'unknown@example.test', 'invalid']) {
      const r = await f.post('/auth/email-code/request', undefined, {
        email: address,
      });
      expect(r.status).toBe(202);
      expect(await r.json()).toEqual({ status: 'accepted' });
      expect(r.headers.get('cache-control')).toBe('no-store');
    }
  });
  it('stores only the digest and sets a host-only secure HttpOnly cookie', async () => {
    const f = fixture();
    const r = await f.post('/auth/email-code/redeem');
    expect(r.status).toBe(204);
    const cookie = r.headers.get('set-cookie')!;
    expect(cookie).toMatch(/^__Host-nennbox-session=/);
    for (const flag of ['Secure', 'HttpOnly', 'Path=/', 'SameSite=Lax'])
      expect(cookie).toContain(flag);
    expect(cookie).not.toContain('Domain=');
    const credential = cookie.split(';')[0]!.split('=')[1]!;
    expect(f.staff.sessions.create).toHaveBeenCalledWith(
      expect.objectContaining({ tokenHash: digestStaffToken(credential) }),
    );
    expect(
      JSON.stringify(vi.mocked(f.staff.sessions.create).mock.calls),
    ).not.toContain(credential);
  });
  it('blocks cookie writes without same Origin and never invokes OIDC bootstrap', async () => {
    const f = fixture();
    const cookie = '__Host-nennbox-session=' + token;
    expect((await f.post('/auth/session', null, {}, cookie)).status).toBe(403);
    await f.app.request('/admin/session', { headers: { cookie } });
    expect(f.memberships.resolvePermissions).toHaveBeenCalledWith(
      expect.objectContaining({ issuer: 'nennbox' }),
      expect.anything(),
      undefined,
    );
  });
  it('does not retry rejected sessions or persistence failures', async () => {
    const f = fixture();
    const cookie = '__Host-nennbox-session=' + token;
    for (const result of [null, new Error('database unavailable')]) {
      vi.mocked(f.staff.sessions.authenticate).mockClear();
      if (result instanceof Error)
        vi.mocked(f.staff.sessions.authenticate).mockRejectedValueOnce(result);
      else
        vi.mocked(f.staff.sessions.authenticate).mockResolvedValueOnce(result);
      expect(
        (await f.app.request('/admin/session', { headers: { cookie } })).status,
      ).toBe(401);
      expect(f.staff.sessions.authenticate).toHaveBeenCalledTimes(1);
    }
  });
  it('revokes the presented credential on logout and prevents anonymous foreign logout', async () => {
    const f = fixture();
    expect((await f.post('/auth/logout', null)).status).toBe(403);
    const r = await f.post(
      '/auth/logout',
      undefined,
      {},
      '__Host-nennbox-session=' + token,
    );
    expect(r.status).toBe(204);
    expect(f.staff.sessions.revokeToken).toHaveBeenCalledWith(
      digestStaffToken(token),
      expect.any(Date),
    );
    expect(r.headers.get('set-cookie')).toContain('Max-Age=0');
  });
});

describe('first administrator setup', () => {
  const setupToken = 'S'.repeat(40);
  function setupFixture(empty = true) {
    const f = fixture();
    f.staff.setupToken = setupToken;
    const memberships = f.memberships as unknown as {
      hasNoMembers: () => Promise<boolean>;
      resolvePermissions: ReturnType<typeof vi.fn>;
    };
    memberships.hasNoMembers = vi.fn(async () => empty);
    memberships.resolvePermissions = vi.fn(async () => new Set(['role:admin']));
    return { ...f, memberships };
  }
  const body = { token: setupToken, email, code: '123456' };

  it('claims the first administrator with token and email proof, then sets the cookie', async () => {
    const f = setupFixture();
    f.staff.onSetupComplete = vi.fn(async () => {});
    const r = await f.post('/auth/setup', undefined, body);
    expect(r.status).toBe(204);
    expect(f.staff.onSetupComplete).toHaveBeenCalledOnce();
    expect(r.headers.get('set-cookie')).toMatch(/^__Host-nennbox-session=/);
    expect(f.memberships.resolvePermissions).toHaveBeenCalledWith(
      expect.objectContaining({ issuer: 'nennbox', emailVerified: true }),
      expect.anything(),
      { issuer: 'nennbox', subject: expect.any(String) },
    );
    expect(f.staff.setupToken).toBeUndefined();
  });

  it('limits unauthenticated mail tests before setup state or SMTP is touched', async () => {
    const f = setupFixture();
    const send = vi.fn(async () => {});
    f.deps.selfHosting = { instanceId: 'test', mailTest: { send } };
    const app = createApp(f.deps);
    const attempt = (token: string, remoteAddress = '127.0.0.1') =>
      app.request(
        '/auth/setup/mail-test',
        {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            origin: 'https://app.test',
          },
          body: JSON.stringify({ token, to: email }),
        },
        { incoming: { socket: { remoteAddress } } },
      );
    for (let i = 0; i < 10; i++)
      expect((await attempt('wrong')).status).toBe(401);
    expect((await attempt(setupToken)).status).toBe(429);
    expect(f.memberships.hasNoMembers).not.toHaveBeenCalled();
    expect(send).not.toHaveBeenCalled();
  });

  it('does not undo a successful setup when secret cleanup fails', async () => {
    const f = setupFixture();
    f.staff.onSetupComplete = vi.fn(async () => {
      throw new Error('disk error');
    });
    const warning = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      expect((await f.post('/auth/setup', undefined, body)).status).toBe(204);
      expect(f.staff.setupToken).toBeUndefined();
      expect(warning).toHaveBeenCalledOnce();
    } finally {
      warning.mockRestore();
    }
  });

  it('answers a wrong token, a missing token and a closed setup identically and consumes no code', async () => {
    const f = setupFixture();
    const wrong = await f.post('/auth/setup', undefined, {
      ...body,
      token: 'x',
    });
    const closed = setupFixture(false);
    const late = await closed.post('/auth/setup', undefined, body);
    const none = fixture();
    const absent = await none.post('/auth/setup', undefined, body);
    for (const r of [wrong, late, absent]) {
      expect(r.status).toBe(401);
      expect(await r.json()).toEqual({ status: 'invalid_setup' });
    }
    expect(f.staff.service.redeem).not.toHaveBeenCalled();
    expect(closed.staff.service.redeem).not.toHaveBeenCalled();
  });

  it('refuses a session when the role was not granted (lost the race)', async () => {
    const f = setupFixture();
    f.memberships.resolvePermissions = vi.fn(async () => new Set<string>());
    const r = await f.post('/auth/setup', undefined, body);
    expect(r.status).toBe(401);
    expect(r.headers.get('set-cookie')).toBeNull();
  });

  it('requires the canonical Origin and rate-limits attempts', async () => {
    const f = setupFixture();
    expect(
      (await f.post('/auth/setup', 'https://foreign.test', body)).status,
    ).toBe(403);
    for (let i = 0; i < 12; i += 1)
      await f.post('/auth/setup', undefined, { ...body, token: 'bad' + i });
    expect((await f.post('/auth/setup', undefined, body)).status).toBe(401);
    expect(f.staff.service.redeem).not.toHaveBeenCalled();
  });

  it('advertises setup in /auth/config only while the deployment is empty', async () => {
    const open = setupFixture();
    expect(await (await open.app.request('/auth/config')).json()).toMatchObject(
      { setup: true },
    );
    const closed = setupFixture(false);
    expect(
      await (await closed.app.request('/auth/config')).json(),
    ).not.toHaveProperty('setup');
  });

  it('accepts loopback HTTP as canonical origin but never other plain HTTP', () => {
    const f = fixture();
    f.deps.staffEmailCode = {
      ...f.staff,
      canonicalOrigin: 'http://127.0.0.1:5173',
    };
    expect(() => createApp(f.deps)).not.toThrow();
    f.deps.staffEmailCode = {
      ...f.staff,
      canonicalOrigin: 'http://192.168.1.5',
    };
    expect(() => createApp(f.deps)).toThrow(/HTTPS/);
  });
});

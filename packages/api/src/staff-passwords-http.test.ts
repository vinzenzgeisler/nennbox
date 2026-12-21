import { describe, expect, it, vi } from 'vitest';
import type { StaffPasswordCrypto, StaffPasswordStore } from '@nennbox/core';
import { createApp } from './app.js';
import { testDeps } from './testing.js';
import { createInMemoryRegistrationRateLimiter } from './rate-limit.js';
import { digestStaffToken, type StaffEmailCodeHttp } from './staff-auth.js';

const origin = 'https://app.test';
const token = 'a'.repeat(43);
const cookie = '__Host-nennbox-session=' + token;
const email = 'staff@example.test';
const password = 'Verein am See seit 1987';
const account = {
  id: '20000000-0000-4000-8000-000000000001',
  email,
  emailVerified: true as const,
  displayName: 'Staff',
  locale: 'de',
  status: 'active' as const,
};
function fixture() {
  const passwords = {
    recover: vi.fn(async () => true),
    crypto: {
      hash: vi.fn<StaffPasswordCrypto['hash']>(async () => 'encoded'),
      needsRehash: vi.fn<StaffPasswordCrypto['needsRehash']>(() => false),
      verify: vi.fn<StaffPasswordCrypto['verify']>(async () => false),
    },
    store: {
      configured: vi.fn(async () => false),
      set: vi.fn(
        async () =>
          'updated' as 'updated' | 'reauthentication_required' | 'invalid',
      ),
      signIn: vi.fn<StaffPasswordStore['signIn']>(async () => false),
      reset: vi.fn(async () => true),
    },
  };
  const staff = {
    canonicalOrigin: origin,
    clientKey: (ip: string) => digestStaffToken(ip),
    now: () => new Date(),
    admission: createInMemoryRegistrationRateLimiter(),
    service: {
      request: vi.fn(),
      redeem: vi.fn(async () => ({
        status: 'authenticated' as const,
        account,
      })),
    },
    sessions: {
      authenticate: vi.fn(async () => account),
      revokeToken: vi.fn(async () => {}),
    },
    passwords,
  } as unknown as StaffEmailCodeHttp;
  const deps = testDeps({
    config: {
      deploymentMode: 'community',
      organizationId: '10000000-0000-4000-8000-000000000001',
    },
    organizations: { getById: async () => null, update: async () => null },
    events: { listByOrganization: async () => [], getById: async () => null },
    staffEmailCode: staff,
    memberships: { resolvePermissions: vi.fn(async () => new Set<string>()) },
  });
  const app = createApp(deps);
  const request = (
    path: string,
    data?: unknown,
    options: {
      ip?: string;
      cookie?: string;
      origin?: string;
      authorization?: string;
    } = {},
  ) =>
    app.request(
      path,
      {
        method: data === undefined ? 'GET' : 'POST',
        headers: {
          'content-type': 'application/json',
          origin: options.origin ?? origin,
          ...(options.cookie ? { cookie: options.cookie } : {}),
          ...(options.authorization
            ? { authorization: options.authorization }
            : {}),
        },
        ...(data === undefined ? {} : { body: JSON.stringify(data) }),
      },
      { incoming: { socket: { remoteAddress: options.ip ?? '127.0.0.1' } } },
    );
  return { app, staff, passwords, request, deps };
}

describe('staff password HTTP boundary', () => {
  it('uses the same status, payload and cache policy for every failed address', async () => {
    const f = fixture();
    for (const address of [
      email,
      'unknown@example.test',
      'invalid',
      'DISABLED@example.test',
    ]) {
      const response = await f.request('/auth/password/sign-in', {
        email: address,
        password,
      });
      expect(response.status).toBe(401);
      expect(await response.json()).toEqual({ status: 'invalid_credentials' });
      expect(response.headers.get('set-cookie')).toBeNull();
      expect(response.headers.get('cache-control')).toBe('no-store');
    }
    expect(f.passwords.store.signIn).toHaveBeenCalledTimes(4);
  });

  it('limits the same account across IPs and uses the same failure payload', async () => {
    const f = fixture();
    for (let i = 0; i < 7; i++) {
      const response = await f.request(
        '/auth/password/sign-in',
        { email: i % 2 ? email.toUpperCase() : email, password },
        { ip: '127.0.0.' + (i + 1) },
      );
      expect(response.status).toBe(401);
      expect(await response.json()).toEqual({ status: 'invalid_credentials' });
    }
    expect(f.passwords.store.signIn).toHaveBeenCalledTimes(5);
    // Password limits must not lock out email-code recovery.
    const requested = await f.request('/auth/email-code/request', { email });
    expect(requested.status).toBe(202);
    expect(f.staff.service.request).toHaveBeenCalledOnce();
  });

  it('limits one IP across different accounts without trusting forged XFF', async () => {
    const f = fixture();
    for (let i = 0; i < 32; i++) {
      const response = await f.request('/auth/password/sign-in', {
        email: 'account-' + i + '@example.test',
        password,
      });
      expect(response.status).toBe(401);
    }
    expect(f.passwords.store.signIn).toHaveBeenCalledTimes(30);
  });

  it('issues a secure opaque cookie on success and revokes the previous cookie', async () => {
    const f = fixture();
    f.passwords.store.signIn.mockResolvedValue(true);
    const response = await f.request(
      '/auth/password/sign-in',
      { email, password },
      { cookie },
    );
    expect(response.status).toBe(204);
    const set = response.headers.get('set-cookie')!;
    expect(set).toMatch(/__Host-nennbox-session=[A-Za-z0-9_-]{43}/);
    expect(set).toContain('HttpOnly');
    expect(set).toContain('Secure');
    expect(set).toContain('SameSite=Lax');
    expect(f.staff.sessions.revokeToken).toHaveBeenCalledWith(
      digestStaffToken(token),
      expect.any(Date),
    );
    const passed = f.passwords.store.signIn.mock.calls[0]![0];
    expect(passed.sessionTokenHash).toMatch(/^[a-f0-9]{64}$/);
    expect(await passed.verify('stored')).toBe(false);
    expect(f.passwords.crypto.verify).toHaveBeenCalledWith('stored', password);
  });

  it('transports a replacement hash only after successful verification of an older policy', async () => {
    const f = fixture();
    f.passwords.store.signIn.mockResolvedValue(true);
    await f.request('/auth/password/sign-in', { email, password });
    const passed = f.passwords.store.signIn.mock.calls[0]![0];
    f.passwords.crypto.verify.mockResolvedValue(true);
    f.passwords.crypto.needsRehash.mockReturnValue(true);
    expect(await passed.verify('legacy')).toEqual({
      verified: true,
      replacementHash: 'encoded',
    });
    expect(f.passwords.crypto.hash).toHaveBeenCalledExactlyOnceWith(password);
    f.passwords.crypto.hash.mockClear();
    f.passwords.crypto.verify.mockResolvedValue(false);
    expect(await passed.verify('legacy')).toBe(false);
    expect(await passed.verify(null)).toBe(false);
    expect(f.passwords.crypto.hash).not.toHaveBeenCalled();
  });

  it.each(['/auth/password/sign-in', '/auth/password', '/auth/password/reset'])(
    'rejects foreign origin before auth work for %s',
    async (path) => {
      const f = fixture();
      expect(
        (
          await f.request(
            path,
            { email, password, code: '123456' },
            { cookie, origin: 'https://evil.test' },
          )
        ).status,
      ).toBe(403);
      expect(f.passwords.crypto.hash).not.toHaveBeenCalled();
      expect(f.passwords.store.signIn).not.toHaveBeenCalled();
    },
  );

  it('requires an authenticated built-in cookie for configuration and password changes', async () => {
    const f = fixture();
    expect((await f.request('/auth/password')).status).toBe(401);
    expect((await f.request('/auth/password', { password })).status).toBe(401);
    expect(
      (
        await f.request(
          '/auth/password',
          { password },
          { cookie, authorization: 'Bearer foreign' },
        )
      ).status,
    ).toBe(401);
    expect(f.passwords.store.set).not.toHaveBeenCalled();
    expect(
      (await f.request('/auth/password', undefined, { cookie })).status,
    ).toBe(200);
    expect(f.passwords.store.configured).toHaveBeenCalledWith(account.id);
  });

  it('checks weak-password policy before storage and preserves session-bound step-up rejection', async () => {
    const f = fixture();
    expect(
      (
        await f.request(
          '/auth/password',
          { password: 'password123' },
          { cookie },
        )
      ).status,
    ).toBe(400);
    expect(f.passwords.crypto.hash).not.toHaveBeenCalled();
    f.passwords.store.set.mockResolvedValue('reauthentication_required');
    const response = await f.request(
      '/auth/password',
      {
        password,
        accountId: 'foreign-account',
        organizationId: 'foreign-tenant',
      },
      { cookie },
    );
    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({
      status: 'reauthentication_required',
    });
    expect(f.passwords.store.set).toHaveBeenCalledWith({
      accountId: account.id,
      sessionTokenHash: digestStaffToken(token),
      replacementSessionTokenHash: expect.stringMatching(/^[a-f0-9]{64}$/),
      userAgent: null,
      passwordHash: 'encoded',
      now: f.staff.now,
    });
  });

  it('resets only the mail-proven account and issues the atomically-created replacement cookie', async () => {
    const f = fixture();
    const response = await f.request('/auth/password/reset', {
      email,
      code: '123456',
      password,
      accountId: 'foreign-account',
    });
    expect(response.status).toBe(204);
    expect(response.headers.get('set-cookie')).toContain(
      '__Host-nennbox-session=',
    );
    expect(f.passwords.recover).toHaveBeenCalledWith({
      email,
      code: '123456',
      clientKey: digestStaffToken('127.0.0.1'),
      passwordHash: 'encoded',
      sessionTokenHash: expect.stringMatching(/^[a-f0-9]{64}$/),
      userAgent: null,
    });
    expect(f.staff.service.redeem).not.toHaveBeenCalled();
    expect(f.passwords.store.reset).not.toHaveBeenCalled();
  });

  it('does not mutate any credential or session after invalid mail proof', async () => {
    const f = fixture();
    f.passwords.recover.mockResolvedValue(false);
    for (const address of [email, 'unknown@example.test']) {
      const response = await f.request('/auth/password/reset', {
        email: address,
        code: '654321',
        password,
      });
      expect(response.status).toBe(401);
      expect(await response.json()).toEqual({ status: 'invalid_code' });
      expect(response.headers.get('set-cookie')).toBeNull();
    }
    expect(f.passwords.store.reset).not.toHaveBeenCalled();
    expect(f.staff.sessions.revokeToken).not.toHaveBeenCalled();
  });
});

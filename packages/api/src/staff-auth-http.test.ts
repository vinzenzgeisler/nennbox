import { describe, expect, it, vi } from 'vitest';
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

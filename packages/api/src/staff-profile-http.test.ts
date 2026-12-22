import { describe, expect, it, vi } from 'vitest';
import { Hono } from 'hono';
import { registerStaffAuthRoutes } from './routes/staff-auth.js';
import type { ApiRoutesContext } from './routes/context.js';
import type { StaffEmailCodeHttp } from './staff-auth.js';

function fixture() {
  const account = { id: 'own-account', displayName: 'Alex', locale: 'de' };
  const profile = {
    getProfile: vi.fn(async () => account),
    updateProfile: vi.fn(async (_id: string, value: object) => ({
      ...account,
      ...value,
    })),
  };
  const authenticate = vi.fn(async () => ({
    issuer: 'nennbox',
    subject: account.id,
  }));
  const app = new Hono();
  registerStaffAuthRoutes({
    app,
    deps: {
      config: {},
      authenticator: { authenticate },
      staffEmailCode: {
        canonicalOrigin: 'https://app.test',
        profile,
      } as unknown as StaffEmailCodeHttp,
    },
  } as unknown as ApiRoutesContext);
  const request = (body?: unknown, headers: Record<string, string> = {}) =>
    app.request('/auth/profile', {
      method: body === undefined ? 'GET' : 'PATCH',
      headers: {
        cookie: '__Host-nennbox-session=' + 'a'.repeat(43),
        origin: 'https://app.test',
        'content-type': 'application/json',
        ...headers,
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
  return { request, profile, authenticate };
}
describe('own-account profile HTTP', () => {
  it('reads only the authenticated account and never returns email or identifiers', async () => {
    const f = fixture();
    const response = await f.request();
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      displayName: 'Alex',
      locale: 'de',
    });
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(f.profile.getProfile).toHaveBeenCalledWith('own-account');
  });
  it('trims and saves the name and language for the signed-in account', async () => {
    const f = fixture();
    const response = await f.request({ displayName: '  Sam  ', locale: 'en' });
    expect(response.status).toBe(200);
    expect(f.profile.updateProfile).toHaveBeenCalledWith('own-account', {
      displayName: 'Sam',
      locale: 'en',
    });
    expect(await response.json()).toEqual({ displayName: 'Sam', locale: 'en' });
  });
  it.each([
    null,
    [],
    {},
    { displayName: ' ', locale: 'de' },
    { displayName: 'a'.repeat(121), locale: 'de' },
    { displayName: 'Alex\nAdmin', locale: 'de' },
    { displayName: 'Alex', locale: 'fr' },
    { displayName: 'Alex', locale: 'de', accountId: 'other-account' },
    { displayName: 'Alex', locale: 'de', email: 'other@example.test' },
  ])(
    'rejects invalid data and arbitrary account selection: %j',
    async (body) => {
      const f = fixture();
      expect((await f.request(body)).status).toBe(400);
      expect(f.profile.updateProfile).not.toHaveBeenCalled();
    },
  );
  it('requires JSON and bounds the request', async () => {
    const f = fixture();
    expect((await f.request({}, { 'content-type': 'text/plain' })).status).toBe(
      415,
    );
    expect(
      (await f.request({ displayName: 'a'.repeat(3000), locale: 'de' })).status,
    ).toBe(413);
    expect(f.profile.updateProfile).not.toHaveBeenCalled();
  });
  it.each(['', 'https://evil.test'])(
    'rejects missing or foreign write origins',
    async (origin) => {
      const f = fixture();
      expect(
        (await f.request({ displayName: 'Alex', locale: 'en' }, { origin }))
          .status,
      ).toBe(403);
      expect(f.profile.updateProfile).not.toHaveBeenCalled();
    },
  );
  it('rejects missing sessions, bearer auth and foreign identities', async () => {
    const f = fixture();
    expect((await f.request(undefined, { cookie: '' })).status).toBe(401);
    expect(
      (await f.request(undefined, { authorization: 'Bearer token' })).status,
    ).toBe(401);
    f.authenticate.mockResolvedValue({
      issuer: 'external',
      subject: 'someone',
    });
    expect((await f.request()).status).toBe(401);
    expect(f.profile.getProfile).not.toHaveBeenCalled();
  });
  it('fails closed for disabled/deleted accounts and hides provider errors', async () => {
    const f = fixture();
    f.profile.getProfile.mockResolvedValueOnce(null!);
    expect((await f.request()).status).toBe(401);
    f.profile.updateProfile.mockRejectedValueOnce(
      new Error('database details'),
    );
    const response = await f.request({ displayName: 'Alex', locale: 'en' });
    expect(response.status).toBe(503);
    expect(await response.text()).not.toContain('database details');
  });
});

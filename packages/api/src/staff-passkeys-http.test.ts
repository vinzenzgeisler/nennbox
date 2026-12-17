import { beforeEach, expect, it, vi } from 'vitest';
import { staffSessionCookie } from '@nennbox/core';
import { createApp } from './app.js';
import { testDeps } from './testing.js';
import { digestStaffToken, type StaffEmailCodeHttp } from './staff-auth.js';
import { createInMemoryRegistrationRateLimiter } from './rate-limit.js';

const audit = vi.hoisted(() => vi.fn());
vi.mock('./staff-passkey-rejections.js', () => ({
  createPasskeyRejectionAudit: () => audit,
}));
beforeEach(() => vi.clearAllMocks());
const token = 'a'.repeat(43);
const identity = {
  issuer: 'nennbox',
  subject: '20000000-0000-4000-8000-000000000001',
  email: 'staff@example.test',
  displayName: 'Staff',
};
function fixture(origin = 'https://app.test') {
  const registrationOptions = vi.fn(async () => ({
    status: 'reauthentication_required',
  }));
  const verifyRegistration = vi.fn(async () => ({
    status: 'reauthentication_required',
  }));
  const verifyAuthentication = vi.fn(async () => ({ status: 'invalid' }));
  const consume = vi.fn(createInMemoryRegistrationRateLimiter().consume);
  const staff = {
    canonicalOrigin: origin,
    admission: { consume },
    clientKey: () => 'b'.repeat(64),
    now: () => new Date(),
    sessions: {
      authenticate: async () => ({
        id: identity.subject,
        email: identity.email,
        emailVerified: true,
        displayName: identity.displayName,
        locale: 'de',
        status: 'active',
      }),
    },
    service: {},
    passkeys: {
      service: {
        registrationOptions,
        verifyRegistration,
        verifyAuthentication,
      },
      store: {},
    },
  } as unknown as StaffEmailCodeHttp;
  const app = createApp(
    testDeps({
      config: {
        deploymentMode: 'community',
        organizationId: '10000000-0000-4000-8000-000000000001',
      },
      organizations: { getById: async () => null, update: async () => null },
      events: { listByOrganization: async () => [], getById: async () => null },
      staffEmailCode: staff,
      memberships: { resolvePermissions: async () => new Set(['role:viewer']) },
    }),
  );
  const post = (
    path: string,
    body: unknown = {
      challengeToken: 'proof',
      response: { id: 'private-credential-id' },
      name: 'Laptop',
    },
  ) =>
    app.request(
      path,
      {
        method: 'POST',
        headers: {
          origin,
          'content-type': 'application/json',
          cookie: staffSessionCookie.name + '=' + token,
        },
        body: JSON.stringify(body),
      },
      { incoming: { socket: { remoteAddress: '127.0.0.1' } } },
    );
  return {
    app,
    post,
    registrationOptions,
    verifyRegistration,
    verifyAuthentication,
    consume,
  };
}

it('passes the concrete cookie digest to both enrollment boundaries and preserves step-up rejection', async () => {
  const f = fixture();
  for (const action of ['options', 'verify']) {
    const response = await f.post('/auth/passkeys/register/' + action);
    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({
      status: 'reauthentication_required',
    });
  }
  expect(f.registrationOptions).toHaveBeenCalledWith(
    {
      id: identity.subject,
      email: identity.email,
      displayName: identity.displayName,
    },
    digestStaffToken(token),
  );
  expect(f.verifyRegistration).toHaveBeenCalledWith(
    expect.objectContaining({ sessionTokenHash: digestStaffToken(token) }),
  );
  expect(audit.mock.calls).toEqual([['rejected'], ['rejected']]);
});

it.each([
  'http://127.0.0.1:5173',
  'https://127.0.0.1',
  'https://[::1]',
  'https://internal',
])(
  'exposes disabled capability and blocks enrollment for %s',
  async (origin) => {
    const f = fixture(origin);
    const response = await f.app.request('/auth/passkeys/capabilities');
    expect(await response.json()).toEqual({ enabled: false });
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect((await f.post('/auth/passkeys/register/options')).status).toBe(503);
    expect(f.registrationOptions).not.toHaveBeenCalled();
  },
);

it('exposes a suitable canonical host as enabled', async () => {
  const f = fixture('http://localhost:5173');
  expect(
    await (await f.app.request('/auth/passkeys/capabilities')).json(),
  ).toEqual({ enabled: true });
});

it('counts malformed and early store rejections without attacker-controlled labels', async () => {
  const f = fixture();
  expect(
    (await f.post('/auth/passkeys/authenticate/verify', null)).status,
  ).toBe(401);
  expect((await f.post('/auth/passkeys/authenticate/verify')).status).toBe(401);
  expect(f.verifyAuthentication).toHaveBeenCalledOnce();
  expect(audit.mock.calls).toEqual([['rejected'], ['rejected']]);
});

it.each(['options', 'verify'])(
  'counts HTTP limit hits on authentication %s',
  async (action) => {
    const f = fixture();
    f.consume.mockResolvedValueOnce({ allowed: false, retryAfterMs: 60_000 });
    expect((await f.post('/auth/passkeys/authenticate/' + action)).status).toBe(
      action === 'options' ? 429 : 401,
    );
    expect(audit).toHaveBeenCalledExactlyOnceWith('limited');
  },
);

it('counts credential limits without recording credential IDs', async () => {
  const f = fixture();
  f.consume
    .mockResolvedValueOnce({ allowed: true, retryAfterMs: 0 })
    .mockResolvedValueOnce({ allowed: false, retryAfterMs: 60_000 });
  expect((await f.post('/auth/passkeys/authenticate/verify')).status).toBe(401);
  expect(f.verifyAuthentication).not.toHaveBeenCalled();
  expect(audit).toHaveBeenCalledExactlyOnceWith('limited');
});

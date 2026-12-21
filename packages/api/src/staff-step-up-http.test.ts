import { expect, it, vi } from 'vitest';
import { staffSessionCookie } from '@nennbox/core';
import { createApp } from './app.js';
import { testDeps } from './testing.js';
import { digestStaffToken, type StaffEmailCodeHttp } from './staff-auth.js';
import { createInMemoryRegistrationRateLimiter } from './rate-limit.js';

const token = 'a'.repeat(43);
const account = {
  id: '20000000-0000-4000-8000-000000000001',
  email: 'staff@example.test',
  emailVerified: true,
  displayName: 'Staff',
  locale: 'de',
  status: 'active',
};
function fixture() {
  const request = vi.fn(async () => ({ status: 'accepted' }));
  const redeem = vi.fn(async () => ({ status: 'authenticated', account }));
  const stepUpEmail = vi.fn(() => ({ request, redeem }));
  const authenticationOptions = vi.fn(async () => ({
    options: {},
    challengeToken: 'challenge',
  }));
  const verifyAuthentication = vi.fn(async () => ({
    status: 'authenticated',
    accountId: account.id,
    sessionId: 'original',
  }));
  const create = vi.fn();
  const revokeToken = vi.fn();
  const consume = vi.fn(createInMemoryRegistrationRateLimiter().consume);
  const staff = {
    canonicalOrigin: 'https://app.test',
    clientKey: () => 'b'.repeat(64),
    now: () => new Date(),
    admission: { consume },
    service: {},
    stepUpEmail,
    sessions: { authenticate: async () => account, create, revokeToken },
    passkeys: {
      service: { authenticationOptions, verifyAuthentication },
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
    body: unknown = {},
    headers: Record<string, string> = {},
  ) =>
    app.request(
      '/auth/step-up/' + path,
      {
        method: 'POST',
        headers: {
          origin: 'https://app.test',
          'content-type': 'application/json',
          cookie: staffSessionCookie.name + '=' + token,
          ...headers,
        },
        body: JSON.stringify(body),
      },
      { incoming: { socket: { remoteAddress: '127.0.0.1' } } },
    );
  return {
    post,
    request,
    redeem,
    stepUpEmail,
    authenticationOptions,
    verifyAuthentication,
    consume,
    create,
    revokeToken,
  };
}

it('takes the account email and proof session only from the authenticated cookie', async () => {
  const f = fixture();
  const requested = await f.post('email-code/request', {
    email: 'attacker@example.test',
    locale: 'en',
  });
  expect(requested.status).toBe(202);
  expect(requested.headers.get('cache-control')).toBe('no-store');
  expect(requested.headers.has('set-cookie')).toBe(false);
  expect(f.stepUpEmail).toHaveBeenCalledWith(
    account.id,
    digestStaffToken(token),
  );
  expect(f.request).toHaveBeenCalledWith({
    email: account.email,
    clientKey: 'b'.repeat(64),
    locale: 'en',
  });
  const redeemed = await f.post('email-code/redeem', { code: '123456' });
  expect(redeemed.status).toBe(204);
  expect(f.redeem).toHaveBeenCalledWith({
    email: account.email,
    clientKey: 'b'.repeat(64),
    code: '123456',
  });
  expect(redeemed.headers.has('set-cookie')).toBe(false);
  expect(f.create).not.toHaveBeenCalled();
  expect(f.revokeToken).not.toHaveBeenCalled();
});

it('binds passkey options and verify to the same current account and session', async () => {
  const f = fixture();
  expect((await f.post('passkey/options')).status).toBe(200);
  expect(f.authenticationOptions).toHaveBeenCalledWith({
    accountId: account.id,
    sessionTokenHash: digestStaffToken(token),
  });
  const response = { id: 'credential' };
  const result = await f.post('passkey/verify', {
    challengeToken: 'proof',
    response,
  });
  expect(result.status).toBe(204);
  expect(f.verifyAuthentication).toHaveBeenCalledWith({
    stepUp: { accountId: account.id },
    sessionTokenHash: digestStaffToken(token),
    challengeToken: 'proof',
    response,
  });
  expect(result.headers.has('set-cookie')).toBe(false);
  expect(f.create).not.toHaveBeenCalled();
  expect(f.revokeToken).not.toHaveBeenCalled();
});

it('rejects cross-origin, bearer and anonymous proofs before verification', async () => {
  const f = fixture();
  expect(
    (await f.post('email-code/redeem', {}, { origin: 'https://evil.test' }))
      .status,
  ).toBe(403);
  expect(
    (await f.post('email-code/redeem', {}, { authorization: 'Bearer value' }))
      .status,
  ).toBe(401);
  expect((await f.post('email-code/redeem', {}, { cookie: '' })).status).toBe(
    401,
  );
  expect(f.redeem).not.toHaveBeenCalled();
});

it('fails closed on invalid proof, malformed body, oversize and exhausted admission', async () => {
  const f = fixture();
  f.redeem.mockResolvedValueOnce({ status: 'invalid_code' } as never);
  expect((await f.post('email-code/redeem', { code: '000000' })).status).toBe(
    401,
  );
  f.verifyAuthentication.mockResolvedValueOnce({ status: 'invalid' } as never);
  expect((await f.post('passkey/verify', {})).status).toBe(401);
  expect((await f.post('email-code/request', null)).status).toBe(400);
  expect(
    (await f.post('email-code/request', { code: 'x'.repeat(17000) })).status,
  ).toBe(413);
  f.consume.mockResolvedValueOnce({ allowed: false, retryAfterMs: 60_000 });
  expect((await f.post('email-code/request')).status).toBe(429);
});

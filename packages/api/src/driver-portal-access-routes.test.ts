import { describe, expect, it, vi } from 'vitest';
import type { DriverPortalRepository } from '@nennbox/adapter-postgres';
import { createApp } from './app.js';
import { testDeps, testRegistration } from './testing.js';
import { createInMemoryRegistrationRateLimiter } from './rate-limit.js';

const organization = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const token = 'b'.repeat(43);
const cookie = `driver_portal_session=${token}`;

function fixture() {
  const now = { value: 0 };
  const redeem = vi.fn(async (_ctx: unknown, presented: string) =>
    presented === token
      ? {
          token: 'c'.repeat(43),
          source: 'mail-link' as const,
          maxAgeSeconds: 2_592_000,
        }
      : null,
  );
  const logoutAll = vi.fn(async () => true);
  const requestStepUp = vi.fn(async () => true);
  const confirmStepUp = vi.fn(
    async (_ctx: unknown, _t: string, code: string) => code === '123456',
  );
  const confirmStepUpAnswer = vi.fn(
    async (_ctx: unknown, _t: string, answer: string) =>
      answer === '70173'
        ? { confirmed: true, attemptsLeft: 5 }
        : { confirmed: false, attemptsLeft: 4 },
  );
  const mailLinkResendInfo = vi.fn(async (_ctx: unknown, presented: string) =>
    presented === token ? { maskedEmail: 't***@example.test' } : null,
  );
  const resendLink = vi.fn(async () => ({ maskedEmail: 't***@example.test' }));
  const driverPortal = {
    session: async (_ctx: unknown, presented: string) =>
      presented === token ? { groupId: 'g', eventId: 'e' } : null,
    redeem,
    logoutAll,
    requestStepUp,
    confirmStepUp,
    confirmStepUpAnswer,
    mailLinkResendInfo,
    resendLink,
  } as unknown as DriverPortalRepository;
  const app = createApp(
    testDeps({
      config: { deploymentMode: 'community', organizationId: organization },
      organizations: { getById: async () => null, update: async () => null },
      events: {
        listByOrganization: async () => [],
        getById: async () => null,
      },
      driverPortal,
      objectStorage: {} as never,
      publicRegistration: testRegistration(
        {},
        createInMemoryRegistrationRateLimiter({ now: () => now.value }),
      ),
    }),
  );
  return {
    app,
    redeem,
    logoutAll,
    requestStepUp,
    confirmStepUp,
    confirmStepUpAnswer,
    mailLinkResendInfo,
    resendLink,
  };
}

const remote = { incoming: { socket: { remoteAddress: '203.0.113.7' } } };

const post = (
  f: ReturnType<typeof fixture>,
  path: string,
  body: unknown,
  withCookie = true,
) =>
  f.app.request(
    path,
    {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        ...(withCookie ? { cookie } : {}),
      },
      body: JSON.stringify(body),
    },
    remote,
  );

describe('driver portal personal link routes (#291)', () => {
  it('keeps private headers on invalid-token paths across the shared route helpers', async () => {
    const f = fixture();
    for (const [path, body] of [
      ['redeem', { token: 'bad' }],
      ['logout-all', {}],
      ['mail-link/resend', { token: 'bad' }],
      ['mail-link/resend-info', { token: 'bad' }],
      ['step-up/request', {}],
      ['step-up/confirm', { code: 'bad' }],
      ['step-up/challenge', { answer: '' }],
    ] as const) {
      const response = await post(
        f,
        `/public/driver-portal/${path}`,
        body,
        false,
      );
      expect(response.headers.get('cache-control')).toBe('private, no-store');
    }
  });

  it('redeem sets the cookie lifetime the repository reports (30-day mail link)', async () => {
    const f = fixture();
    const ok = await post(f, '/public/driver-portal/redeem', { token }, false);
    expect(ok.status).toBe(200);
    expect(ok.headers.get('set-cookie')).toContain('Max-Age=2592000');
    expect(ok.headers.get('set-cookie')).toContain('HttpOnly');
    expect(ok.headers.get('set-cookie')).toContain('SameSite=Strict');
    const dead = await post(
      f,
      '/public/driver-portal/redeem',
      { token: 'd'.repeat(43) },
      false,
    );
    expect(dead.status).toBe(404);
  });

  it('logout-all revokes the whole group and clears the cookie', async () => {
    const f = fixture();
    const out = await post(f, '/public/driver-portal/logout-all', {});
    expect(out.status).toBe(200);
    expect(f.logoutAll).toHaveBeenCalledWith(expect.anything(), token);
    expect(out.headers.get('set-cookie')).toContain('Max-Age=0');
  });

  it('resend answers uniformly for unknown tokens so nothing can be enumerated', async () => {
    const f = fixture();
    const known = await post(
      f,
      '/public/driver-portal/mail-link/resend',
      { token, locale: 'de' },
      false,
    );
    const unknown = await post(
      f,
      '/public/driver-portal/mail-link/resend',
      { token: 'd'.repeat(43), locale: 'de' },
      false,
    );
    const malformed = await post(
      f,
      '/public/driver-portal/mail-link/resend',
      { token: 'nope' },
      false,
    );
    for (const response of [known, unknown, malformed])
      expect(response.status).toBe(200);
    expect(await known.json()).toEqual({ sent: true });
    expect(await unknown.json()).toEqual({ sent: true });
    expect(await malformed.json()).toEqual({ sent: true });
    // Both well-formed tokens reach the repository; the answer stays
    // identical, so nothing can be enumerated. The malformed one never does.
    expect(f.resendLink).toHaveBeenCalledTimes(2);
  });

  it('resend-info shows the masked address only for a live token', async () => {
    const f = fixture();
    const known = await post(
      f,
      '/public/driver-portal/mail-link/resend-info',
      { token },
      false,
    );
    expect(await known.json()).toEqual({
      maskedEmail: 't***@example.test',
    });
    const unknown = await post(
      f,
      '/public/driver-portal/mail-link/resend-info',
      { token: 'd'.repeat(43) },
      false,
    );
    expect(await unknown.json()).toEqual({ maskedEmail: null });
  });

  it('step-up request answers uniformly; confirm maps the code result', async () => {
    const f = fixture();
    const requested = await post(f, '/public/driver-portal/step-up/request', {
      locale: 'de',
    });
    expect(requested.status).toBe(200);
    expect(await requested.json()).toEqual({ sent: true });
    expect(f.requestStepUp).toHaveBeenCalledWith(
      expect.anything(),
      token,
      'de',
    );
    // Without a session the answer stays uniform.
    const anonymous = await post(
      f,
      '/public/driver-portal/step-up/request',
      { locale: 'de' },
      false,
    );
    expect(await anonymous.json()).toEqual({ sent: true });
    const confirmed = await post(f, '/public/driver-portal/step-up/confirm', {
      code: '123456',
    });
    expect(confirmed.status).toBe(200);
    expect(await confirmed.json()).toEqual({ confirmed: true });
    const wrong = await post(f, '/public/driver-portal/step-up/confirm', {
      code: '654321',
    });
    expect(wrong.status).toBe(404);
    expect(await wrong.json()).toEqual({ confirmed: false });
  });

  it('security question: one answer shape, attempts left, no oracle without a session', async () => {
    const f = fixture();
    const path = '/public/driver-portal/step-up/challenge';
    const right = await post(f, path, { answer: '70173' });
    expect(right.status).toBe(200);
    expect(await right.json()).toEqual({ confirmed: true, attemptsLeft: 5 });
    const wrong = await post(f, path, { answer: '99999' });
    expect(wrong.status).toBe(200);
    expect(await wrong.json()).toEqual({ confirmed: false, attemptsLeft: 4 });
    expect(f.confirmStepUpAnswer).toHaveBeenCalledWith(
      expect.anything(),
      token,
      '99999',
    );
    // No cookie, an unknown field, an empty or oversized answer: the same
    // flat refusal, and the repository is never asked.
    f.confirmStepUpAnswer.mockClear();
    const refusals = [
      await post(f, path, { answer: '70173' }, false),
      await post(f, path, { answer: '70173', field: 'street' }),
      await post(f, path, { answer: '   ' }),
      await post(f, path, { answer: 'x'.repeat(33) }),
    ];
    for (const refusal of refusals) {
      expect(refusal.status).toBe(404);
      expect(await refusal.json()).toEqual({
        confirmed: false,
        attemptsLeft: 0,
      });
    }
    expect(f.confirmStepUpAnswer).not.toHaveBeenCalled();
  });

  it('security question: rate-limited per client like the code confirmation', async () => {
    const f = fixture();
    const statuses: number[] = [];
    for (let i = 0; i < 14; i++)
      statuses.push(
        (
          await post(f, '/public/driver-portal/step-up/challenge', {
            answer: '1',
          })
        ).status,
      );
    expect(statuses.slice(0, 12).every((status) => status === 200)).toBe(true);
    expect(statuses.slice(12)).toEqual([429, 429]);
  });
});

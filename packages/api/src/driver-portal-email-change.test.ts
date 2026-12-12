import { describe, expect, it, vi } from 'vitest';
import type { DriverPortalRepository } from '@nennbox/adapter-postgres';
import { createApp } from './app.js';
import { testDeps, testRegistration } from './testing.js';
import { createInMemoryRegistrationRateLimiter } from './rate-limit.js';

const token = 'a'.repeat(43);
const remote = { incoming: { socket: { remoteAddress: '203.0.113.7' } } };
function fixture() {
  const requestEmailChange = vi.fn().mockResolvedValue(false);
  const confirmEmailChange = vi.fn().mockResolvedValue(false);
  const driverPortal = {
    requestEmailChange,
    confirmEmailChange,
  } as unknown as DriverPortalRepository;
  const app = createApp(
    testDeps({
      config: {
        deploymentMode: 'community',
        organizationId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
      },
      organizations: { getById: async () => null, update: async () => null },
      events: {
        listByOrganization: async () => [],
        getById: async () => null,
        getMutationEvent: async () => null,
      },
      driverPortal,
      publicRegistration: testRegistration(
        {},
        createInMemoryRegistrationRateLimiter({ now: () => 0 }),
      ),
    }),
  );
  const post = (
    phase: string,
    body: unknown,
    headers: Record<string, string> = {},
  ) =>
    app.request(
      `/public/driver-portal/email-change/${phase}`,
      {
        method: 'POST',
        headers: {
          cookie: `driver_portal_session=${token}`,
          'content-type': 'application/json',
          ...headers,
        },
        body: JSON.stringify(body),
      },
      remote,
    );
  return { requestEmailChange, confirmEmailChange, post };
}

describe('participant email-change routes', () => {
  it('keeps failure and success requests non-enumerating and never cacheable', async () => {
    const f = fixture();
    for (const result of [false, true]) {
      f.requestEmailChange.mockResolvedValue(result);
      const response = await f.post('request', {
        email: 'new@example.test',
        locale: 'en',
      });
      expect(response.status).toBe(200);
      expect(response.headers.get('cache-control')).toBe('private, no-store');
      expect(await response.json()).toEqual({ sent: true });
    }
    expect(f.requestEmailChange).toHaveBeenLastCalledWith(
      expect.objectContaining({ organizationId: expect.any(String) }),
      token,
      'new@example.test',
      'en',
    );
  });
  it('returns step_up_required at either phase', async () => {
    const f = fixture();
    f.requestEmailChange.mockResolvedValue('step_up_required');
    f.confirmEmailChange.mockResolvedValue('step_up_required');
    for (const [phase, body] of [
      ['request', { email: 'new@example.test' }],
      ['confirm', { code: '123456' }],
    ] as const) {
      const response = await f.post(phase, body);
      expect(response.status).toBe(403);
      expect(await response.json()).toEqual({ error: 'step_up_required' });
    }
  });
  it('expires the cookie only after a successful confirmation', async () => {
    const f = fixture();
    const failure = await f.post('confirm', { code: '123456' });
    expect(await failure.json()).toEqual({ confirmed: false });
    expect(failure.headers.has('set-cookie')).toBe(false);
    f.confirmEmailChange.mockResolvedValue(true);
    const success = await f.post('confirm', { code: '123456' });
    expect(await success.json()).toEqual({ confirmed: true });
    expect(success.headers.get('set-cookie')).toContain('Max-Age=0');
  });
  it('rejects cross-origin calls, missing sessions and invalid bodies without invoking repositories', async () => {
    const f = fixture();
    for (const [phase, body, headers] of [
      [
        'request',
        { email: 'new@example.test' },
        { origin: 'https://evil.test' },
      ],
      ['request', { email: 'new@example.test' }, { cookie: '' }],
      ['request', { email: 'invalid' }, {}],
      ['confirm', { code: '123456' }, { origin: 'https://evil.test' }],
      ['confirm', { code: '123456' }, { cookie: '' }],
      ['confirm', { code: 'nope' }, {}],
    ] as Array<[string, unknown, Record<string, string>]>) {
      const response = await f.post(phase, body, headers);
      expect(await response.json()).toEqual(
        phase === 'request' ? { sent: true } : { confirmed: false },
      );
    }
    expect(f.requestEmailChange).not.toHaveBeenCalled();
    expect(f.confirmEmailChange).not.toHaveBeenCalled();
  });
});

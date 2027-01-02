import { describe, expect, it, vi } from 'vitest';
import type { DriverPortalRepository } from '@nennbox/adapter-postgres';
import { createApp } from './app.js';
import { testDeps, testRegistration } from './testing.js';
import { createInMemoryRegistrationRateLimiter } from './rate-limit.js';

const token = 'p'.repeat(43);
const remote = { incoming: { socket: { remoteAddress: '203.0.113.109' } } };
function fixture() {
  const request = vi.fn(async () => undefined);
  const resendLink = vi.fn(async () => null);
  const requestStepUp = vi.fn(async () => true);
  const requestEmailChange = vi.fn(async () => true);
  const app = createApp(
    testDeps({
      config: {
        deploymentMode: 'community',
        organizationId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
      },
      organizations: { getById: async () => null, update: async () => null },
      events: { listByOrganization: async () => [], getById: async () => null },
      driverPortal: {
        request,
        resendLink,
        requestStepUp,
        requestEmailChange,
      } as unknown as DriverPortalRepository,
      publicRegistration: testRegistration(
        {},
        createInMemoryRegistrationRateLimiter({ now: () => 0 }),
      ),
    }),
  );
  return {
    request,
    resendLink,
    requestStepUp,
    requestEmailChange,
    post: (path: string, body: unknown) =>
      app.request(
        '/public/driver-portal/' + path,
        {
          method: 'POST',
          headers: {
            cookie: 'driver_portal_session=' + token,
            'content-type': 'application/json',
          },
          body: JSON.stringify(body),
        },
        remote,
      ),
  };
}
describe('prepared participant locale portal pass-through', () => {
  it.each(['de', 'en', 'cs', 'pl'] as const)(
    'retains %s at every portal request boundary',
    async (locale) => {
      const f = fixture();
      const email = 'portal-http-' + locale + '@example.test';
      expect(
        await (
          await f.post('request', { eventSlug: 'event', email, locale })
        ).json(),
      ).toEqual({ accepted: true });
      expect(f.request).toHaveBeenLastCalledWith(
        expect.anything(),
        'event',
        email,
        locale,
      );
      expect(
        await (await f.post('mail-link/resend', { token, locale })).json(),
      ).toEqual({ sent: true });
      expect(f.resendLink).toHaveBeenLastCalledWith(
        expect.anything(),
        token,
        locale,
      );
      expect(
        await (await f.post('step-up/request', { locale })).json(),
      ).toEqual({ sent: true });
      expect(f.requestStepUp).toHaveBeenLastCalledWith(
        expect.anything(),
        token,
        locale,
      );
      expect(
        await (await f.post('email-change/request', { email, locale })).json(),
      ).toEqual({ sent: true });
      expect(f.requestEmailChange).toHaveBeenLastCalledWith(
        expect.anything(),
        token,
        email,
        locale,
      );
    },
  );
  it('does not relabel an unknown language and retains neutral private responses', async () => {
    const f = fixture();
    for (const [path, body] of [
      [
        'request',
        {
          eventSlug: 'event',
          email: 'portal-invalid-109h@example.test',
          locale: 'fr',
        },
      ],
      ['mail-link/resend', { token, locale: 'fr' }],
      ['step-up/request', { locale: 'fr' }],
      [
        'email-change/request',
        { email: 'portal-invalid-109h@example.test', locale: 'fr' },
      ],
    ] as const) {
      const response = await f.post(path, body);
      expect(response.headers.get('cache-control')).toBe('private, no-store');
      expect(response.status).toBe(path === 'request' ? 400 : 200);
    }
    for (const call of [
      f.request,
      f.resendLink,
      f.requestStepUp,
      f.requestEmailChange,
    ])
      expect(call).not.toHaveBeenCalled();
  });
});

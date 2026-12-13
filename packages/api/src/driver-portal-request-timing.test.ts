import { afterEach, expect, it, vi } from 'vitest';
import type { DriverPortalRepository } from '@nennbox/adapter-postgres';
import { createApp } from './app.js';
import { testDeps, testRegistration } from './testing.js';

afterEach(() => vi.useRealTimers());

it('pads known, unknown and deduped addresses to the same response floor, without cutting off slow work', async () => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] });
  const request = vi.fn(async (_ctx: unknown, _slug: string, email: string) => {
    // Unknown address takes only a lookup; known includes token/outbox work.
    const delay = email.startsWith('slow')
      ? 700
      : email.startsWith('known')
        ? 150
        : 5;
    await new Promise<void>((resolve) => setTimeout(resolve, delay));
  });
  const app = createApp(
    testDeps({
      config: {
        deploymentMode: 'community',
        organizationId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
      },
      organizations: { getById: async () => null, update: async () => null },
      events: { listByOrganization: async () => [], getById: async () => null },
      driverPortal: { request } as unknown as DriverPortalRepository,
      objectStorage: {} as never,
      publicRegistration: testRegistration({}),
    }),
  );
  for (const [email, duration] of [
    ['known@example.test', 500],
    ['unknown@example.test', 500],
    ['deduped@example.test', 500],
    ['slow@example.test', 700],
  ] as const) {
    let settled = false;
    const pending = Promise.resolve(
      app.request(
        '/public/driver-portal/request',
        {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ eventSlug: 'event', email }),
        },
        { incoming: { socket: { remoteAddress: '203.0.113.7' } } },
      ),
    ).then((response) => {
      settled = true;
      return response;
    });
    await vi.advanceTimersByTimeAsync(duration - 1);
    expect(settled).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    const response = await pending;
    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toBe('private, no-store');
    expect(await response.json()).toEqual({ accepted: true });
  }
  expect(request).toHaveBeenCalledTimes(4);
});

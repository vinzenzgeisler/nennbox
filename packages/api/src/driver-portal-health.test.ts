import { describe, expect, it, vi } from 'vitest';
import type { DriverPortalRepository } from '@nennbox/adapter-postgres';
import { createApp } from './app.js';
import { testDeps, testRegistration } from './testing.js';
import { createInMemoryRegistrationRateLimiter } from './rate-limit.js';

const organization = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const entryId = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const token = 'a'.repeat(43);
const cookie = `driver_portal_session=${token}`;
const remote = { incoming: { socket: { remoteAddress: '203.0.113.7' } } };
const path = `/public/driver-portal/entries/${entryId}`;
function fixture() {
  let now = 0;
  const deleteHealthData = vi.fn(async () => true);
  const healthErasureView = vi.fn(async () => ({
    healthErasureOnly: true,
    entries: [{ id: entryId }],
  }));
  const submitChanges = vi.fn();
  const withdraw = vi.fn();
  const ownsEntry = vi.fn();
  const driverPortal = {
    session: async () => null,
    view: async () => null,
    healthErasureView,
    deleteHealthData,
    submitChanges,
    withdraw,
    ownsEntry,
  } as unknown as DriverPortalRepository;
  const app = createApp(
    testDeps({
      config: { deploymentMode: 'community', organizationId: organization },
      organizations: { getById: async () => null, update: async () => null },
      events: { listByOrganization: async () => [], getById: async () => null },
      driverPortal,
      objectStorage: {} as never,
      publicRegistration: testRegistration(
        {},
        createInMemoryRegistrationRateLimiter({ now: () => now }),
      ),
    }),
  );
  return {
    app,
    deleteHealthData,
    healthErasureView,
    submitChanges,
    withdraw,
    ownsEntry,
    advance: () => {
      now += 60_001;
    },
  };
}

describe('driver portal erasure scope', () => {
  it('reloads only erasure targets and keeps all normal mutation gates closed', async () => {
    const f = fixture();
    const response = await f.app.request(
      '/public/driver-portal/health-erasure',
      {
        headers: { cookie },
      },
      remote,
    );
    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toBe('private, no-store');
    expect(await response.json()).toEqual({
      healthErasureOnly: true,
      entries: [{ id: entryId }],
    });
    for (const [url, method, body] of [
      [path, 'PATCH', { changes: { phone: '12345' } }],
      [`${path}/withdraw`, 'POST', { confirmed: true }],
      [`${path}/documents`, 'POST', {}],
      [`${path}/changes/${entryId}/withdraw`, 'POST', {}],
      ['/public/driver-portal/payment/checkout', 'POST', {}],
      ['/public/driver-portal/payment/cancel', 'POST', {}],
    ] as const) {
      const denied = await f.app.request(
        url,
        {
          method,
          headers: { cookie, 'content-type': 'application/json' },
          body: JSON.stringify(body),
        },
        remote,
      );
      expect(denied.status).toBe(404);
    }
    expect(f.submitChanges).not.toHaveBeenCalled();
    expect(f.withdraw).not.toHaveBeenCalled();
    expect(f.ownsEntry).not.toHaveBeenCalled();
    expect(
      (
        await f.app.request(
          '/public/driver-portal',
          { headers: { cookie } },
          remote,
        )
      ).status,
    ).toBe(404);
    const missing = await f.app.request('/public/driver-portal/health-erasure');
    expect(missing.status).toBe(404);
    expect(f.healthErasureView).toHaveBeenCalledTimes(1);
  });

  it('uses the existing client/tenant budget with Retry-After and a recovering window', async () => {
    const f = fixture();
    const erase = (env = remote) =>
      f.app.request(
        `${path}/health-data`,
        { method: 'DELETE', headers: { cookie } },
        env,
      );
    for (let i = 0; i < 12; i++) expect((await erase()).status).toBe(200);
    const blocked = await erase();
    expect(blocked.status).toBe(429);
    expect(blocked.headers.get('retry-after')).toBe('60');
    expect(blocked.headers.get('cache-control')).toBe('private, no-store');
    expect(f.deleteHealthData).toHaveBeenCalledTimes(12);
    expect(
      (await erase({ incoming: { socket: { remoteAddress: '203.0.113.8' } } }))
        .status,
    ).toBe(200);
    f.advance();
    expect((await erase()).status).toBe(200);
  });

  it('cannot reset the DELETE budget by spoofing X-Forwarded-For from an untrusted peer', async () => {
    const f = fixture();
    for (let i = 0; i < 14; i++) {
      const response = await f.app.request(
        `${path}/health-data`,
        {
          method: 'DELETE',
          headers: { cookie, 'x-forwarded-for': `198.51.100.${i + 1}` },
        },
        remote,
      );
      expect(response.status).toBe(i < 12 ? 200 : 429);
      if (i >= 12) expect(response.headers.get('retry-after')).toBe('60');
    }
    expect(f.deleteHealthData).toHaveBeenCalledTimes(12);
    // A forged identity is not a substitute for missing socket identity.
    expect(
      (
        await f.app.request(`${path}/health-data`, {
          method: 'DELETE',
          headers: { cookie, 'x-forwarded-for': '198.51.100.1' },
        })
      ).status,
    ).toBe(503);
  });

  it('fails closed without client identity and rejects cross-origin erasure before spending budget', async () => {
    const f = fixture();
    expect(
      (
        await f.app.request(`${path}/health-data`, {
          method: 'DELETE',
          headers: { cookie },
        })
      ).status,
    ).toBe(503);
    expect(
      (
        await f.app.request(
          `${path}/health-data`,
          {
            method: 'DELETE',
            headers: { cookie, origin: 'https://foreign.test' },
          },
          remote,
        )
      ).status,
    ).toBe(404);
    expect(f.deleteHealthData).not.toHaveBeenCalled();
  });
});

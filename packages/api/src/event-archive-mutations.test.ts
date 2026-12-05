import { describe, expect, it, vi } from 'vitest';
import { organizationId, permissionsForRole } from '@nennbox/core';
import { createApp } from './app.js';
import { testDeps, testRegistration } from './testing.js';
import { eventMutationTarget } from './routes/event-mutation-guard.js';

const id = '20000000-0000-4000-8000-000000000001';
const org = organizationId('10000000-0000-4000-8000-000000000001');
function fixture() {
  const resolve = vi.fn(async () => ({ status: 'archived' as const }));
  const deps = testDeps({
    config: { deploymentMode: 'community', organizationId: org },
    organizations: { getById: async () => null, update: async () => null },
    events: {
      listByOrganization: async () => [],
      getById: async () => null,
      getMutationEvent: resolve,
    },
    authenticator: {
      authenticate: async () => ({ issuer: 'test', subject: 'admin' }),
    },
    memberships: {
      resolvePermissions: async () => permissionsForRole('admin'),
    },
    publicRegistration: testRegistration({}),
    driverPortal: {
      session: async () => ({ eventId: id, groupId: id }),
    } as never,
    passengers: { admin: {} as never, public: {} as never },
    paymentProvider: {} as never,
    paymentRefunds: {
      requestReconciliation: async () => 'not_found',
      abandonReservation: async () => 'not_found',
    } as never,
    objectStorage: {} as never,
    startNumbers: {} as never,
    workbasket: {} as never,
  });
  return { app: createApp(deps), resolve };
}

describe('archived operational HTTP mutation inventory', () => {
  it('rejects every registered event/resource mutation before handlers, body parsing or side effects', async () => {
    const { app, resolve } = fixture();
    const tested = new Set<string>();
    for (const route of app.routes) {
      if (!['POST', 'PATCH', 'PUT', 'DELETE'].includes(route.method)) continue;
      if (
        !/^\/admin\/(events|entries|entry-changes|message-campaigns)\/:/.test(
          route.path,
        )
      )
        continue;
      const path = route.path.replace(/:[^/]+/g, id);
      if (route.method === 'DELETE' && /^\/admin\/events\/[^/]+$/.test(path))
        continue;
      if (/\/(entries\.csv|print-documents|preview)$/.test(path)) continue;
      const key = `${route.method} ${route.path}`;
      if (tested.has(key)) continue;
      tested.add(key);
      const request = new Request(`http://localhost${path}`, {
        method: route.method,
      });
      expect(eventMutationTarget(request), key).not.toBeNull();
      const response = await app.request(request);
      expect(response.status, key).toBe(409);
      expect(await response.json(), key).toEqual({
        error: 'Archived event is read-only',
      });
    }
    expect(tested.size).toBeGreaterThan(35);
    expect(resolve).toHaveBeenCalledTimes(tested.size);
  });

  it('keeps accounting routes (payments, refunds, corrections) available on archived events', async () => {
    const { app, resolve } = fixture();
    const tested = new Set<string>();
    for (const route of app.routes) {
      if (!['POST', 'PATCH', 'PUT', 'DELETE'].includes(route.method)) continue;
      if (!/^\/admin\/(invoices|payments)\/:/.test(route.path)) continue;
      const path = route.path.replace(/:[^/]+/g, id);
      tested.add(`${route.method} ${path}`);
      expect(
        eventMutationTarget(
          new Request(`http://localhost${path}`, { method: route.method }),
        ),
        path,
      ).toBeNull();
    }
    expect(tested.size).toBeGreaterThanOrEqual(6);
    // No archive preflight ran for any accounting route.
    expect(resolve).not.toHaveBeenCalled();
    const response = await app.request(
      `http://localhost/admin/invoices/${id}/refund-reservations/k/reconcile`,
      { method: 'POST' },
    );
    expect(response.status).not.toBe(409);
  });

  it('rejects all authenticated operational portal mutations, before storage or payment effects', async () => {
    const { app, resolve } = fixture();
    const tested = new Set<string>();
    for (const route of app.routes) {
      if (!['POST', 'PATCH', 'PUT', 'DELETE'].includes(route.method)) continue;
      if (
        !route.path.startsWith('/public/driver-portal/entries/') &&
        !route.path.startsWith('/public/driver-portal/payment/')
      )
        continue;
      if (route.path.endsWith('/health-data')) continue;
      const path = route.path.replace(/:[^/]+/g, id);
      const key = `${route.method} ${path}`;
      if (tested.has(key)) continue;
      tested.add(key);
      const response = await app.request(`http://localhost${path}`, {
        method: route.method,
        headers: { cookie: `driver_portal_session=${'a'.repeat(43)}` },
      });
      expect(response.status, key).toBe(409);
    }
    expect(tested.size).toBe(6);
    expect(resolve).toHaveBeenCalledTimes(tested.size);
  });

  it('keeps archive reads, projections, exports and explicit deletion separate', () => {
    for (const [method, path] of [
      ['GET', `/admin/entries/${id}`],
      ['POST', `/admin/events/${id}/entries.csv`],
      ['POST', `/admin/events/${id}/messages/recipients/preview`],
      ['POST', `/admin/events/${id}/print-documents`],
      ['DELETE', `/admin/events/${id}`],
    ] as const)
      expect(
        eventMutationTarget(new Request(`http://localhost${path}`, { method })),
      ).toBeNull();
  });
});

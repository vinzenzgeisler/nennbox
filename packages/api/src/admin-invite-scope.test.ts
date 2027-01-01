import { describe, expect, it, vi } from 'vitest';
import {
  createRequestContext,
  membershipRoles,
  organizationId,
  permissionsForRole,
  type MembershipRole,
  type RequestContext,
} from '@nennbox/core';
import { createApp } from './app.js';
import type { ApiDeps } from './types.js';
import { allowsAdminEventScope } from './admin-event-scope.js';
import { testDeps } from './testing.js';
const org = '10000000-0000-4000-8000-000000000001';
const own = '20000000-0000-4000-8000-000000000001';
const foreign = '20000000-0000-4000-8000-000000000002';
const missing = '20000000-0000-4000-8000-000000000003';
const ctx = (
  role: MembershipRole = 'admin',
  eventIds: readonly string[] | null = [own],
) =>
  createRequestContext({
    deploymentMode: 'community',
    subject: { issuer: 'scope-test', subject: 'scope-user' },
    organizationId: organizationId(org),
    permissions: permissionsForRole(role),
    capabilities: new Set(),
    correlationId: 'scope-test',
    ...(eventIds !== null ? { eventIds } : {}),
  });
const resolver = {
  resolveAccessEvent: vi.fn(
    async (_ctx: RequestContext, resource: { id: string }) =>
      resource.id === missing ? null : resource.id,
  ),
};
const request = (
  path: string,
  method = 'GET',
  body?: unknown,
  headers?: HeadersInit,
) =>
  new Request('https://scope.test' + path, {
    method,
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    ...(headers ? { headers } : {}),
  });
function appFor(role: MembershipRole, scoped = true) {
  const context = scoped ? ctx(role) : ctx(role, null);
  return createApp(
    testDeps({
      config: { deploymentMode: 'community', organizationId: org },
      contextResolvers: {
        public: async () => context,
        member: async () => context,
      },
      memberships: {
        resolvePermissions: async () => context.permissions,
        resolveEventGrant: async () =>
          scoped ? { eventIds: [own], permissions: context.permissions } : null,
      },
      team: {} as NonNullable<ApiDeps['team']>,
      tickets: {
        list: async () => [],
        unreadCount: async () => 0,
      } as unknown as NonNullable<ApiDeps['tickets']>,
      objectStorage: {} as NonNullable<ApiDeps['objectStorage']>,
      startNumbers: {} as NonNullable<ApiDeps['startNumbers']>,
      workbasket: {} as NonNullable<ApiDeps['workbasket']>,
      legalTexts: {} as NonNullable<ApiDeps['legalTexts']>,
      passengers: {} as NonNullable<ApiDeps['passengers']>,
      organizations: { getById: async () => null, update: async () => null },
      events: {
        ...resolver,
        listByOrganization: async () => [{ id: own }, { id: foreign }],
        getById: async () => null,
      },
      mountAdditionalRoutes: (app) => {
        app.get('/admin/unknown', (c) => c.json({ secret: true }));
        app.get('/admin/events/:eventId/new/:unreviewedId', (c) =>
          c.json({ secret: true }),
        );
        app.use('/admin/*', async (_c, next) => {
          await next();
        });
      },
    }),
  );
}

describe('central invitation event-scope authorization', () => {
  it.each(membershipRoles)(
    'checks every registered admin route for scoped %s',
    async (role) => {
      const app = appFor(role);
      const routes = app.routes.filter(
        (route) => route.path.startsWith('/admin/') && route.method !== 'ALL',
      );
      expect(
        routes.filter((route) => /:eventId|:entryId/.test(route.path)).length,
      ).toBeGreaterThan(35);
      for (const route of routes) {
        if (
          [
            '/admin/events',
            '/admin/session',
            '/admin/entries',
            '/admin/tickets',
            '/admin/tickets/unread',
          ].includes(route.path) &&
          route.method === 'GET'
        )
          continue;
        const path = route.path.replace(/:[a-zA-Z][a-zA-Z0-9]*/g, foreign);
        const response = await app.request(
          request(
            path,
            route.method,
            ['GET', 'HEAD'].includes(route.method) ? undefined : {},
          ),
        );
        expect(
          response.status,
          role + ' ' + route.method + ' ' + route.path,
        ).toBe(404);
        expect(await response.json()).toEqual({ error: 'Not found' });
      }
    },
  );
  it.each(membershipRoles)(
    'does not restrict organization-wide %s grants',
    async (role) => {
      const app = appFor(role, false);
      for (const route of app.routes.filter(
        (route) => route.path.startsWith('/admin/') && route.method !== 'ALL',
      )) {
        expect(
          await allowsAdminEventScope(
            ctx(role, null),
            request(route.path),
            resolver,
          ),
        ).toBe(true);
      }
    },
  );
  it('filters the event list and exposes only the authoritative session selection', async () => {
    const app = appFor('admin');
    expect(await (await app.request('/admin/events')).json()).toEqual([
      { id: own },
    ]);
    expect(await (await app.request('/admin/session')).json()).toEqual({
      role: 'admin',
      permissions: [...permissionsForRole('admin')],
      eventIds: [own],
    });
  });
  it('returns identical 404 for foreign and missing resources and unknown routes', async () => {
    const app = appFor('admin');
    for (const path of [
      '/admin/events/' + foreign,
      '/admin/events/' + missing,
      '/admin/unknown',
      '/admin/events/' + own + '/new/' + own,
    ]) {
      const response = await app.request(path);
      expect(response.status).toBe(404);
      expect(await response.json()).toEqual({ error: 'Not found' });
    }
  });
  it('checks explicit event filters while repositories constrain unfiltered entry search', async () => {
    expect(
      await allowsAdminEventScope(
        ctx(),
        request('/admin/entries?search=Name'),
        resolver,
      ),
    ).toBe(true);
    expect(
      await allowsAdminEventScope(
        ctx(),
        request('/admin/entries?eventId=' + own),
        resolver,
      ),
    ).toBe(true);
    expect(
      await allowsAdminEventScope(
        ctx(),
        request('/admin/entries?eventId=' + foreign),
        resolver,
      ),
    ).toBe(false);
  });
  it('checks secondary URL, query and JSON references, including JSON without Content-Type', async () => {
    for (const input of [
      request('/admin/events/' + own + '/entries/' + foreign),
      request('/admin/events/' + own + '?classId=' + foreign),
      request('/admin/events/' + own + '/payments/bulk', 'POST', {
        invoiceIds: [foreign],
      }),
      request(
        '/admin/events/' + own + '/payments/bulk',
        'POST',
        { invoiceIds: [foreign] },
        { 'Content-Type': 'text/plain' },
      ),
      request('/admin/events/' + own, 'PATCH', { unknownId: own }),
    ]) {
      expect(await allowsAdminEventScope(ctx(), input, resolver)).toBe(false);
    }
    expect(
      await allowsAdminEventScope(
        ctx(),
        request('/admin/events/' + own + '/payments/bulk', 'POST', {
          invoiceIds: [own],
        }),
        resolver,
      ),
    ).toBe(true);
  });
  it('fails closed with an empty grant, missing resolver or reserved scope', async () => {
    expect(
      await allowsAdminEventScope(
        ctx('admin', []),
        request('/admin/events'),
        resolver,
      ),
    ).toBe(false);
    expect(
      await allowsAdminEventScope(ctx(), request('/admin/events/' + own), {}),
    ).toBe(false);
  });
});

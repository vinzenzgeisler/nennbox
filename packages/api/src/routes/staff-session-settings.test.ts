import { createApp } from '../app.js';
import { testDeps } from '../testing.js';
import type { StaffEmailCodeHttp } from '../staff-auth.js';
import { Hono } from 'hono';
import { describe, expect, it, vi } from 'vitest';
import {
  createRequestContext,
  organizationId,
  permissionsForRole,
  staffSessionPolicy,
} from '@nennbox/core';
import { createMemberGuard } from './guard.js';
import { registerStaffSessionSettingsRoutes } from './staff-session-settings.js';
import type { ApiRoutesContext } from './context.js';

const path = '/admin/organization/staff-session-policy';
function fixture(role: 'admin' | 'viewer' | null) {
  const settings = {
    get: vi.fn(async () => staffSessionPolicy),
    update: vi.fn(async (policy: typeof staffSessionPolicy) => policy),
  };
  const context = role
    ? createRequestContext({
        organizationId: organizationId('10000000-0000-4000-8000-000000000001'),
        deploymentMode: 'community',
        subject: { issuer: 'nennbox', subject: 'admin' },
        permissions: permissionsForRole(role),
        capabilities: new Set(),
        correlationId: 'test',
      })
    : null;
  const app = new Hono();
  registerStaffSessionSettingsRoutes({
    app,
    deps: { staffEmailCode: { sessionSettings: settings } },
    requireMember: createMemberGuard(async () => context),
  } as unknown as ApiRoutesContext);
  const patch = (body: unknown) =>
    app.request(path, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });
  return { app, patch, settings };
}
describe('club session settings permissions and bounds', () => {
  it.each([
    [null, 401],
    ['viewer', 403],
  ] as const)(
    'rejects %s without reading or writing settings',
    async (role, status) => {
      const f = fixture(role);
      expect((await f.app.request(path)).status).toBe(status);
      expect((await f.patch(staffSessionPolicy)).status).toBe(status);
      expect(f.settings.get).not.toHaveBeenCalled();
      expect(f.settings.update).not.toHaveBeenCalled();
    },
  );
  it('allows only an administrator to read and update bounded choices', async () => {
    const f = fixture('admin');
    expect(await (await f.app.request(path)).json()).toEqual(
      staffSessionPolicy,
    );
    const policy = {
      idleTimeoutMs: 43_200_000,
      absoluteTimeoutMs: 90 * 86_400_000,
    };
    expect((await f.patch(policy)).status).toBe(200);
    expect(f.settings.update).toHaveBeenCalledWith(policy, 'admin');
  });
  it.each([
    null,
    {},
    { ...staffSessionPolicy, absoluteTimeoutMs: 0 },
    { ...staffSessionPolicy, absoluteTimeoutMs: 91 * 86_400_000 },
    { ...staffSessionPolicy, idleTimeoutMs: 1 },
    { ...staffSessionPolicy, other: true },
  ])('rejects invalid policy %j', async (policy) => {
    const f = fixture('admin');
    expect((await f.patch(policy)).status).toBe(400);
    expect(f.settings.update).not.toHaveBeenCalled();
  });
});

it('applies the existing same-origin cookie middleware before settings writes', async () => {
  const settings = {
    get: async () => staffSessionPolicy,
    update: vi.fn(async () => staffSessionPolicy),
  };
  const staff = {
    canonicalOrigin: 'https://app.test',
    sessionSettings: settings,
    sessions: {
      authenticate: async () => ({
        id: 'account',
        email: 'settings486@example.test',
        emailVerified: true,
        displayName: 'Admin',
        locale: 'de',
        status: 'active',
      }),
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
      memberships: {
        resolvePermissions: async () => permissionsForRole('admin'),
      },
    }),
  );
  const request = (origin?: string) =>
    app.request(path, {
      method: 'PATCH',
      headers: {
        'content-type': 'application/json',
        cookie: '__Host-nennbox-session=' + 'a'.repeat(43),
        ...(origin ? { origin } : {}),
      },
      body: JSON.stringify(staffSessionPolicy),
    });
  expect((await request()).status).toBe(403);
  expect((await request('https://other.test')).status).toBe(403);
  expect(settings.update).not.toHaveBeenCalled();
  expect((await request('https://app.test')).status).toBe(200);
  expect(settings.update).toHaveBeenCalledTimes(1);
});

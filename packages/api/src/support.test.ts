import { describe, expect, it, vi } from 'vitest';
import { createApp } from './app.js';
import { testDeps } from './testing.js';
import { loadConfig } from './config.js';
import { createRequestContext, organizationId } from '@nennbox/core';

function setup(
  options: {
    authenticated?: boolean;
    member?: boolean;
    enabled?: boolean;
    status?: 202 | 403 | 429 | 503;
    configured?: boolean;
    deploymentMode?: 'community' | 'cloud';
  } = {},
) {
  const send = vi.fn(async () => options.status ?? 202);
  // Support delivery is Cloud-only; Community has its own explicit rejection test.
  const deploymentMode = options.deploymentMode ?? 'cloud';
  const context = () =>
    options.authenticated === false
      ? null
      : createRequestContext({
          deploymentMode,
          organizationId: organizationId(
            '10000000-0000-4000-8000-000000000001',
          ),
          subject: { issuer: 'test', subject: 'user' },
          permissions: new Set(['organization:read']),
          capabilities: new Set(),
          correlationId: 'support-test',
        });
  const app = createApp(
    testDeps({
      config: {
        deploymentMode,
        organizationId: '10000000-0000-4000-8000-000000000001',
      },
      organizations: { getById: async () => null, update: async () => null },
      contextResolvers: {
        member: async () => context(),
        public: async () => context(),
      },
      events: { getById: async () => null, listByOrganization: async () => [] },
      authenticator: {
        authenticate: async () =>
          options.authenticated === false
            ? null
            : { issuer: 'test', subject: 'user' },
      },
      memberships: {
        resolvePermissions: async () =>
          new Set(options.member === false ? [] : ['organization:read']),
      },
      ...(options.configured === false
        ? {}
        : { support: { enabled: async () => options.enabled ?? true, send } }),
    }),
  );
  const post = (
    body: unknown = { subject: 'Help', message: 'A problem' },
    origin?: string,
  ) =>
    app.request('/admin/support/requests', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        ...(origin ? { origin } : {}),
      },
      body: JSON.stringify(body),
    });
  return { app, post, send };
}
describe('support requests', () => {
  it('disables config and rejects sends in Community even with enabled support', async () => {
    const h = setup({ deploymentMode: 'community', enabled: true });
    const config = await h.app.request('/admin/support/config');
    expect(await config.json()).toEqual({ enabled: false });
    expect((await h.post()).status).toBe(503);
    expect(h.send).not.toHaveBeenCalled();
  });
  it('requires authentication and organization membership for config and sends', async () => {
    for (const [options, status] of [
      [{ authenticated: false }, 401],
      [{ member: false }, 403],
    ] as const) {
      const h = setup(options);
      expect((await h.app.request('/admin/support/config')).status).toBe(
        status,
      );
      expect((await h.post()).status).toBe(status);
      expect(h.send).not.toHaveBeenCalled();
    }
  });
  it('defaults to disabled and exposes only the boolean config', async () => {
    for (const options of [{ configured: false }, { enabled: false }]) {
      const h = setup(options);
      const config = await h.app.request('/admin/support/config');
      expect(config.headers.get('cache-control')).toBe('no-store');
      expect(await config.json()).toEqual({ enabled: false });
      expect((await h.post()).status).toBe(503);
      expect(h.send).not.toHaveBeenCalled();
    }
    expect(
      await (await setup().app.request('/admin/support/config')).json(),
    ).toEqual({ enabled: true });
  });
  it.each([
    null,
    {},
    { subject: ' ', message: 'hi' },
    { subject: 'x'.repeat(201), message: 'hi' },
    { subject: 'x\nBcc: other@example.test', message: 'hi' },
    { subject: 'hello', message: ' ' },
    { subject: 'hello', message: 'x'.repeat(10001) },
    { subject: 'hello', message: 'hi', replyTo: 'attacker@example.test' },
    { subject: 'hello', message: 'hi', recipient: 'attacker@example.test' },
  ])('rejects invalid or recipient-controlled input: %j', async (body) => {
    const h = setup();
    expect((await h.post(body)).status).toBe(400);
    expect(h.send).not.toHaveBeenCalled();
  });
  it('rejects foreign origins before queueing', async () => {
    const h = setup();
    expect((await h.post(undefined, 'https://other.example.test')).status).toBe(
      403,
    );
    expect(h.send).not.toHaveBeenCalled();
  });
  it('queues normalized input under the authenticated organization', async () => {
    const h = setup();
    const response = await h.post({
      subject: ' Help ',
      message: 'First\nsecond',
    });
    expect(response.status).toBe(202);
    expect(await response.json()).toEqual({ accepted: true });
    expect(h.send).toHaveBeenCalledWith(
      expect.objectContaining({
        organizationId: '10000000-0000-4000-8000-000000000001',
        subject: { issuer: 'test', subject: 'user' },
      }),
      { subject: 'Help', message: 'First\nsecond' },
    );
  });
  it.each([403, 429, 503] as const)(
    'reports queue rejection %s without claiming delivery',
    async (status) => {
      const response = await setup({ status }).post();
      expect(response.status).toBe(status);
      if (status === 429)
        expect(response.headers.get('retry-after')).toBe('60');
    },
  );
});

describe('support configuration', () => {
  const base = {
    DEPLOYMENT_MODE: 'community',
    DATABASE_URL: 'postgres://localhost/nennbox',
    COMMUNITY_ORGANIZATION_SLUG: 'club',
    COMMUNITY_ORGANIZATION_NAME: 'Club',
    COMMUNITY_ORGANIZATION_TIMEZONE: 'UTC',
    COMMUNITY_ORGANIZATION_LOCALE: 'en',
  };
  it('is opt-in and accepts a fixed email address', () => {
    expect(loadConfig(base).SUPPORT_EMAIL).toBeUndefined();
    expect(
      loadConfig({ ...base, SUPPORT_EMAIL: 'help@example.test' }).SUPPORT_EMAIL,
    ).toBe('help@example.test');
  });
  it('rejects invalid addresses without disclosing their value', () => {
    expect(() =>
      loadConfig({ ...base, SUPPORT_EMAIL: 'private-invalid-value' }),
    ).toThrow('Invalid configuration variables: SUPPORT_EMAIL');
  });
});

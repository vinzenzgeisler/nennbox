import { createOriginGuard } from './origin-guard.js';
import { describe, it, expect, vi } from 'vitest';
import { Hono } from 'hono';
import {
  createRequestContext,
  organizationId,
  defaultParticipantNotificationSettings,
} from '@nennbox/core';
import { registerParticipantNotificationSettingsRoutes } from './routes/participant-notification-settings.js';
import type { ApiDeps } from './types.js';
import { createMemberGuard } from './routes/guard.js';
describe('participant notification settings routes', () => {
  function setup(permissions: string[]) {
    const app = new Hono();
    const settings = defaultParticipantNotificationSettings();
    const repo = {
      get: vi.fn(async (...args: [{ organizationId: string }]) => {
        void args;
        return settings;
      }),
      update: vi.fn(async (_ctx, value) => value),
    };
    const ctx = createRequestContext({
      deploymentMode: 'cloud',
      organizationId: organizationId('tenant-a'),
      permissions: new Set(permissions),
      capabilities: new Set(),
      correlationId: 'test',
    });
    registerParticipantNotificationSettingsRoutes({
      app,
      deps: { participantNotificationSettings: repo } as unknown as ApiDeps,
      requireMember: createMemberGuard(async () => ctx),
      resolvePublicContext: async () => null,
      originGuard: createOriginGuard({}),
      mode: 'cloud',
      communityOrganizationId: undefined,
    });
    return { app, repo, settings };
  }
  const path = '/admin/organization/participant-notification-settings';
  it('returns tenant defaults to organization readers', async () => {
    const h = setup(['organization:read']);
    const result = await h.app.request(path);
    expect(result.status).toBe(200);
    expect(await result.json()).toEqual(h.settings);
    expect(h.repo.get.mock.calls[0]?.[0]).toMatchObject({
      organizationId: 'tenant-a',
    });
  });
  it('only lets members with the organization update permission write and validates before persisting', async () => {
    const h = setup(['organization:read', 'entry:write', 'payment:write']);
    const request = (body: unknown) => ({
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });
    expect((await h.app.request(path, request(h.settings))).status).toBe(403);
    expect(h.repo.update).not.toHaveBeenCalled();
    const admin = setup(['organization:update']);
    expect(
      (await admin.app.request(path, request({ ...admin.settings, other: {} })))
        .status,
    ).toBe(400);
    expect(admin.repo.update).not.toHaveBeenCalled();
    admin.settings.accepted.de.enabled = false;
    expect(
      (await admin.app.request(path, request(admin.settings))).status,
    ).toBe(200);
    expect(admin.repo.update.mock.calls[0]?.[0]).toMatchObject({
      organizationId: 'tenant-a',
    });
  });
});

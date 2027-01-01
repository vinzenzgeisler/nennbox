import { describe, expect, it, vi } from 'vitest';
import {
  createRequestContext,
  membershipRoles,
  organizationId,
  permissionsForRole,
  type MembershipRole,
} from '@nennbox/core';
import { defaultRegistrationFormConfig } from '@nennbox/contracts';
import { createApp } from './app.js';
import { testDeps } from './testing.js';

const org = '10000000-0000-4000-8000-000000000001';
const own = '20000000-0000-4000-8000-000000000001';
const other = '20000000-0000-4000-8000-000000000002';
const path = (id = own) => '/admin/events/' + id + '/registration-form-config';
const inherited = {
  ...defaultRegistrationFormConfig,
  welcomeText: 'Club welcome',
  organizerNotice: 'Club notice',
};
function fixture(role: MembershipRole, organization: unknown = inherited) {
  const permissions = permissionsForRole(role);
  const context = createRequestContext({
    deploymentMode: 'community',
    subject: { issuer: 'config-scope', subject: 'staff' },
    organizationId: organizationId(org),
    permissions,
    capabilities: new Set(),
    correlationId: 'config-scope',
    eventIds: [own],
  });
  let patch: Record<string, unknown> = { welcomeText: 'Event welcome' };
  const configs = {
    getOrganization: vi.fn(async () => organization),
    getEvent: vi.fn(async () => patch),
    updateOrganization: vi.fn(async () => null),
    updateEvent: vi.fn(async (_ctx, _id, config) => (patch = config)),
  };
  const templates = {
    listTemplates: vi.fn(async () => []),
    saveTemplate: vi.fn(async (_ctx, input) => input),
  };
  const app = createApp(
    testDeps({
      config: { deploymentMode: 'community', organizationId: org },
      contextResolvers: {
        public: async () => context,
        member: async () => context,
      },
      memberships: {
        resolvePermissions: async () => permissions,
        resolveEventGrant: async () => ({ eventIds: [own], permissions }),
      },
      organizations: { getById: async () => null, update: async () => null },
      events: {
        listByOrganization: async () => [],
        getById: async () => null,
        resolveAccessEvent: async (_ctx, resource) => resource.id,
      },
      registrationFormConfigs: configs,
      paymentsArea: {
        previewMethodChange: vi.fn(async () => ({
          needsConfirmation: false,
          removed: [],
          accountChanged: false,
          impact: { openInvoices: 0, participants: 0, pendingCheckouts: 0 },
          eventIds: [own],
        })),
      },
      messages: templates,
    }),
  );
  return { app, configs, templates, permissions };
}
const json = (method: string, body: unknown) => ({
  method,
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(body),
});

describe('event configuration scope matrix', () => {
  it.each(membershipRoles)(
    'reads inherited and effective configuration as %s',
    async (role) => {
      const { app, configs, permissions } = fixture(role);
      const response = await app.request(path());
      const allowed = permissions.has('event:read');
      expect(response.status).toBe(allowed ? 200 : 403);
      if (allowed) {
        expect(await response.json()).toEqual({
          config: { welcomeText: 'Event welcome' },
          inheritedConfig: inherited,
          effectiveConfig: { ...inherited, welcomeText: 'Event welcome' },
        });
        expect(configs.getEvent).toHaveBeenCalledOnce();
        expect(configs.getOrganization).toHaveBeenCalledOnce();
      } else {
        expect(configs.getEvent).not.toHaveBeenCalled();
        expect(configs.getOrganization).not.toHaveBeenCalled();
      }
    },
  );
  it.each(membershipRoles)(
    'writes only event overrides as %s',
    async (role) => {
      const { app, configs, permissions } = fixture(role);
      const patch = {
        organizerNotice: 'Event only',
        changeRights: { phone: 'locked' },
        branding: {
          ...defaultRegistrationFormConfig.branding,
          primaryColor: '#123456',
        },
      };
      const response = await app.request(path(), json('PUT', patch));
      const allowed = permissions.has('event:write');
      expect(response.status).toBe(allowed ? 200 : 403);
      expect(configs.updateEvent).toHaveBeenCalledTimes(allowed ? 1 : 0);
      if (allowed) {
        expect(configs.updateEvent.mock.calls[0]?.[1]).toBe(own);
        expect(configs.updateEvent.mock.calls[0]?.[2]).toEqual(patch);
        expect(
          (await (await app.request(path())).json()).inheritedConfig,
        ).toEqual(inherited);
      }
      expect(configs.updateOrganization).not.toHaveBeenCalled();
    },
  );
  it.each(membershipRoles)(
    'denies foreign events and organization actions as %s',
    async (role) => {
      const { app, configs, templates } = fixture(role);
      for (const [url, options] of [
        [path(other), undefined],
        [path(other), json('PUT', {})],
        ['/admin/organization/registration-form-config', undefined],
        [
          '/admin/organization/registration-form-config',
          json('PUT', inherited),
        ],
        ['/admin/organization/registration-settings', json('PATCH', {})],
        ['/admin/organization', json('PATCH', {})],
        ['/admin/team/invitations', json('POST', {})],
        ['/admin/events/' + other + '/messages/templates', undefined],
        [
          '/admin/events/' + own + '/messages/templates',
          json('POST', {
            eventId: null,
            name: 'Club',
            subject: 'Subject',
            text: 'Text',
          }),
        ],
      ] as const) {
        const response = await app.request(url, options);
        expect(response.status, url).toBe(404);
        expect(await response.json()).toEqual({ error: 'Not found' });
      }
      for (const method of Object.values(configs))
        expect(method).not.toHaveBeenCalled();
      expect(templates.listTemplates).not.toHaveBeenCalled();
      expect(templates.saveTemplate).not.toHaveBeenCalled();
    },
  );
  it('uses defaults when the organization has no configuration and permits inheritance reset', async () => {
    const { app, configs } = fixture('admin', null);
    expect((await (await app.request(path())).json()).inheritedConfig).toEqual(
      defaultRegistrationFormConfig,
    );
    expect((await app.request(path(), json('PUT', {}))).status).toBe(200);
    expect((await (await app.request(path())).json()).effectiveConfig).toEqual(
      defaultRegistrationFormConfig,
    );
    expect(configs.updateOrganization).not.toHaveBeenCalled();
  });
  it('does not load inherited defaults when the event no longer exists', async () => {
    const { app, configs } = fixture('admin');
    configs.getEvent.mockResolvedValueOnce(null as never);
    expect((await app.request(path())).status).toBe(404);
    expect(configs.getOrganization).not.toHaveBeenCalled();
  });
  it.each(membershipRoles)(
    'retains the role permission for event message templates as %s',
    async (role) => {
      const { app, templates, permissions } = fixture(role);
      const url = '/admin/events/' + own + '/messages/templates';
      expect((await app.request(url)).status).toBe(
        permissions.has('entry:read') ? 200 : 403,
      );
      const response = await app.request(
        url,
        json('POST', {
          eventId: own,
          name: 'Event',
          subject: 'Subject',
          text: 'Text',
        }),
      );
      const allowed = permissions.has('role:admin');
      expect(response.status).toBe(allowed ? 201 : 403);
      expect(templates.saveTemplate).toHaveBeenCalledTimes(allowed ? 1 : 0);
    },
  );
});

import { describe, it, expect } from 'vitest';
import {
  createApp,
  createInMemoryRegistrationRateLimiter,
  loadConfig,
  type ApiDeps,
} from './index.js';
import type { RegistrationSettings } from '@nennbox/contracts';
import { defaultRegistrationFormConfig } from '@nennbox/contracts';
import { createRequestContext, getEvent, organizationId } from '@nennbox/core';
import { resolveRegistrationRateLimits } from './rate-limit.js';
import { readFileSync } from 'node:fs';
import { testDeps, testRegistration } from './testing.js';
const config = {
  deploymentMode: 'community' as const,
  organizationId: '10000000-0000-4000-8000-000000000001',
};
const org = {
  id: organizationId(config.organizationId),
  slug: 'demo',
  name: 'Demo',
  status: 'active' as const,
  contactEmail: null,
  websiteUrl: null,
  address: null,
  imprintUrl: null,
  privacyUrl: null,
  timezone: 'UTC',
  locale: 'en',
  currency: 'EUR',
};
const foreignEventId = '20000000-0000-4000-8000-000000000022';
function deps(): ApiDeps {
  return testDeps({
    config,
    organizations: {
      getById: async () => org,
      update: async (_ctx, p) => ({ ...org, ...p }),
    },
    events: {
      listByOrganization: async () => [],
      getById: async () => null,
    },
    publicRegistrationRateLimits: {
      getOrganization: async () => null,
      updateOrganization: async (_context, settings) => ({
        ...(settings.organizationLimit !== undefined
          ? { organizationLimit: settings.organizationLimit }
          : {}),
        ...(settings.eventLimit !== undefined
          ? { eventLimit: settings.eventLimit }
          : {}),
        ...(settings.windowSeconds !== undefined
          ? { windowSeconds: settings.windowSeconds }
          : {}),
      }),
      getEvent: async () => null,
      updateEvent: async (_context, _eventId, settings) => ({
        ...(settings.eventLimit !== undefined
          ? { eventLimit: settings.eventLimit }
          : {}),
        ...(settings.windowSeconds !== undefined
          ? { windowSeconds: settings.windowSeconds }
          : {}),
      }),
      resolvePublicEvent: async (_context, slug) => ({
        eventId: slug,
        organization: null,
        event: null,
      }),
    },
    authenticator: {
      authenticate: async () => ({
        issuer: 'test',
        subject: 'user',
      }),
    },
    memberships: {
      resolvePermissions: async () =>
        new Set(['organization:read', 'organization:update', 'event:read']),
    },
  });
}
describe('admin organization routes', () => {
  it('reports the authenticated membership role without trusting token role claims', async () => {
    for (const role of ['admin', 'member'] as const) {
      const app = createApp(
        testDeps({
          ...deps(),
          memberships: {
            resolvePermissions: async () => new Set([`role:${role}`]),
          },
        }),
      );
      const response = await app.request('/admin/session');
      expect(response.status).toBe(200);
      expect(await response.json()).toEqual({
        role,
        permissions: [`role:${role}`],
      });
    }
    const forbidden = await createApp(deps()).request('/admin/session');
    expect(forbidden.status).toBe(403);
  });

  it('bootstraps the configured Community tenant and ignores untrusted host/organization selectors', async () => {
    const response = await createApp(deps()).request(
      '/runtime/bootstrap?organizationId=foreign',
      {
        headers: {
          host: 'untrusted.example',
          'x-organization-id': '20000000-0000-4000-8000-000000000002',
        },
      },
    );
    expect(response.status).toBe(200);
    const payload = await response.json();
    expect(payload.organization.id).toBe(config.organizationId);
    expect(payload.deploymentMode).toBe('community');
    expect(payload.activeEvent).toBeNull();
  });
  it('derives bank transfer capability only from a valid configured recipient', async () => {
    const api = deps();
    api.runtimeBootstrap = {
      configurationVersion: '1',
      capabilities: ['mail.delivery'],
    };
    api.paymentRecipients = {
      get: async () => null,
      set: async (_ctx, value) => value,
    };
    let response = await createApp(api).request('/runtime/bootstrap');
    expect((await response.json()).capabilities).not.toContain(
      'payment.bank_transfer',
    );
    api.paymentRecipients = {
      get: async () => ({
        accountName: 'Race Club',
        iban: 'DE89370400440532013000',
        bic: null,
      }),
      set: async (_ctx, value) => value,
    };
    response = await createApp(api).request('/runtime/bootstrap');
    expect((await response.json()).capabilities).toEqual(
      expect.arrayContaining(['payment.bank_transfer', 'mail.delivery']),
    );
  });
  it('returns the neutral unavailable response for unknown or disabled installations', async () => {
    const api = deps();
    api.organizations = { ...api.organizations, getById: async () => null };
    const missing = await createApp(api).request('/runtime/bootstrap');
    expect(missing.status).toBe(404);
    expect(await missing.json()).toEqual({ error: 'Runtime unavailable' });
    api.organizations = {
      ...api.organizations,
      getById: async () => ({ ...org, status: 'disabled' }),
    };
    const disabled = await createApp(api).request('/runtime/bootstrap');
    expect(disabled.status).toBe(404);
    expect(await disabled.json()).toEqual({ error: 'Runtime unavailable' });
  });
  it('uses the synthetic two-tenant fixture for cloud contexts and denies foreign IDs', async () => {
    const fixture = JSON.parse(
      readFileSync(
        new URL(
          '../../../docs/security/fixtures/two-tenant.v1.json',
          import.meta.url,
        ),
        'utf8',
      ),
    ) as {
      organizations: {
        organizationId: string;
        slug: string;
        eventId: string;
      }[];
    };
    const [tenantA, tenantB] = fixture.organizations;
    const context = createRequestContext({
      deploymentMode: 'cloud',
      organizationId: organizationId(tenantA!.organizationId),
      permissions: new Set(['event:read', 'event:write']),
      capabilities: new Set(),
      correlationId: 'fixture',
    });
    const storedEvents = [
      { id: tenantA!.eventId, organizationId: tenantA!.organizationId },
      { id: tenantB!.eventId, organizationId: tenantB!.organizationId },
    ];
    const result = await getEvent(context, tenantB!.eventId, {
      events: {
        listByOrganization: async () => [],
        getById: async (ctx, id) => {
          const event = storedEvents.find(
            (candidate) =>
              candidate.id === id &&
              candidate.organizationId === ctx.organizationId,
          );
          return event
            ? {
                ...event,
                organizationId: organizationId(event.organizationId),
                slug: 'fixture',
                name: 'Fixture',
                startsOn: '2027-01-01',
                endsOn: '2027-01-02',
                status: 'draft',
                registrationOpensAt: null,
                registrationClosesAt: null,
                openedAt: null,
                closedAt: null,
                archivedAt: null,
              }
            : null;
        },
      },
    });
    expect(result).toBeNull();
  });
  it('returns 404 for a foreign event ID through the API', async () => {
    const api = deps();
    api.events = {
      listByOrganization: async () => [],
      getById: async (ctx, id) => {
        expect(ctx.organizationId).toBe(config.organizationId);
        expect(id).toBe(foreignEventId);
        return null;
      },
    };
    const response = await createApp(api).request(
      `/admin/events/${foreignEventId}`,
      {
        headers: {
          'X-Organization-Id': '20000000-0000-4000-8000-000000000002',
        },
      },
    );
    expect(response.status).toBe(404);
  });
  it('ignores client tenant and privilege values', async () => {
    const app = createApp(deps());
    const a = await app.request(
      '/admin/organization?organizationId=foreign&role=admin',
      {
        headers: {
          'X-Organization-Id': '20000000-0000-4000-8000-000000000002',
        },
      },
    );
    expect(await a.json()).toEqual(org);
    const b = await app.request('/admin/organization', {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        name: 'Changed',
        organizationId: '20000000-0000-4000-8000-000000000002',
        role: 'admin',
      }),
    });
    expect(b.status).toBe(400);
  });
  it('production-style default denies access', async () => {
    expect(
      (
        await createApp(
          testDeps({
            config,
            organizations: deps().organizations,
            events: deps().events,
          }),
        ).request('/admin/organization')
      ).status,
    ).toBe(401);
  });
  it('fails closed when a verified identity has no active server-side membership', async () => {
    const api = deps();
    api.authenticator = {
      authenticate: async () =>
        ({
          issuer: 'test',
          subject: 'member',
          role: 'admin',
          permissions: ['*'],
        }) as never,
    };
    api.memberships = { resolvePermissions: async () => new Set() };
    expect((await createApp(api).request('/admin/organization')).status).toBe(
      403,
    );
  });
  it('does not leak config values', () => {
    expect(() => loadConfig({ DATABASE_URL: 'secret-value' })).toThrow(
      /DEPLOYMENT_MODE/,
    );
    expect(() => loadConfig({ DATABASE_URL: 'secret-value' })).not.toThrow(
      /secret-value/,
    );
  });
});

describe('registration administration and public endpoints', () => {
  it('audits organization/event form overrides and keeps event configuration tenant-scoped', async () => {
    const api = deps();
    api.memberships = {
      resolvePermissions: async () =>
        new Set([
          'organization:read',
          'organization:update',
          'event:read',
          'event:write',
        ]),
    };
    const writes: string[] = [];
    api.paymentsArea = {
      previewMethodChange: async () => ({
        removed: [],
        accountChanged: false,
        impact: { openInvoices: 0, participants: 0, pendingCheckouts: 0 },
        eventIds: [],
        needsConfirmation: false,
      }),
    } as unknown as typeof api.paymentsArea;
    api.registrationFormConfigs = {
      getOrganization: async () => null,
      updateOrganization: async (_ctx, config, actor) => {
        writes.push(`org:${actor}`);
        return config;
      },
      getEvent: async (_ctx, eventId) =>
        eventId === foreignEventId ? null : null,
      updateEvent: async (_ctx, eventId, _config, actor) => {
        if (eventId === foreignEventId) return null;
        writes.push(`event:${eventId}:${actor}`);
        return defaultRegistrationFormConfig;
      },
    };
    const app = createApp(api);
    const get = await app.request(
      '/admin/organization/registration-form-config',
    );
    expect(get.status).toBe(200);
    expect((await get.json()).config).toMatchObject(
      defaultRegistrationFormConfig,
    );
    const put = await app.request(
      '/admin/organization/registration-form-config',
      {
        method: 'PUT',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(defaultRegistrationFormConfig),
      },
    );
    expect(put.status).toBe(200);
    const foreign = await app.request(
      `/admin/events/${foreignEventId}/registration-form-config`,
      {
        method: 'PUT',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(defaultRegistrationFormConfig),
      },
    );
    expect(foreign.status).toBe(404);
    expect(writes).toHaveLength(1);
  });

  it('rejects forged tenant/event values for public draft and resume routes', async () => {
    const api = deps();
    let saved = 0;
    api.publicRegistration = testRegistration(
      {
        getForm: async () => null,
        submit: async () => ({}),
        verify: async () => false,
        saveDraft: async () => {
          saved++;
          return { sent: true };
        },
        resumeDraft: async () => null,
      },
      createInMemoryRegistrationRateLimiter(),
    );
    const app = createApp(api);
    const draft = {
      firstName: 'A',
      lastName: 'B',
      email: 'a@example.test',
      dateOfBirth: '',
      guardianName: '',
      guardianEmail: '',
      vehicles: [],
      accepted: {},
    };
    const forged = await app.request(
      '/public/organizations/20000000-0000-4000-8000-000000000002/events/event/registration/drafts',
      {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ eventSlug: 'event', language: 'en', draft }),
      },
    );
    expect(forged.status).toBe(404);
    const mismatch = await app.request(
      `/public/organizations/${config.organizationId}/events/event/registration/drafts`,
      {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ eventSlug: 'other', language: 'en', draft }),
      },
    );
    expect(mismatch.status).toBe(400);
    expect(saved).toBe(0);
    const invalidResume = await app.request(
      '/public/registration/resume',
      {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ token: 'not-a-valid-token' }),
      },
      { incoming: { socket: { remoteAddress: '192.0.2.9' } } },
    );
    expect(invalidResume.status).toBe(404);
  });

  it('rejects requested-number lookup under a forged organization', async () => {
    const api = deps();
    let checked = 0;
    api.publicRegistration = testRegistration(
      {
        getForm: async () => null,
        submit: async () => ({}),
        verify: async () => false,
        checkRequestedStartNumber: async () => {
          checked++;
          return { available: true };
        },
      },
      createInMemoryRegistrationRateLimiter(),
    );
    const app = createApp(api);
    const response = await app.request(
      '/public/organizations/20000000-0000-4000-8000-000000000002/events/event/registration/start-number?number=88',
    );
    expect(response.status).toBe(404);
    expect(checked).toBe(0);
  });

  it('hides registration assets from a forged organization path', async () => {
    const api = deps();
    let reads = 0;
    api.objectStorage = {
      put: async () => {
        throw new Error('not used');
      },
      get: async () => {
        reads++;
        return null;
      },
      delete: async () => undefined,
    };
    const response = await createApp(api).request(
      `/public/organizations/20000000-0000-4000-8000-000000000002/events/event/registration-assets/${crypto.randomUUID()}`,
    );
    expect(response.status).toBe(404);
    expect(reads).toBe(0);
  });

  it('serves only branding objects referenced by the requested event configuration', async () => {
    const api = deps();
    const logoA = crypto.randomUUID();
    const logoB = crypto.randomUUID();
    const privateImage = crypto.randomUUID();
    const configFor = (logoLightObjectId: string) => ({
      ...defaultRegistrationFormConfig,
      branding: {
        ...defaultRegistrationFormConfig.branding,
        logoLightObjectId,
      },
    });
    api.publicRegistration = testRegistration(
      {
        getForm: async (_context, slug) => ({
          registrationFormConfig:
            slug === 'event-a' ? configFor(logoA) : configFor(logoB),
        }),
        submit: async () => ({ accepted: true }),
        verify: async () => false,
      },
      createInMemoryRegistrationRateLimiter(),
    );
    const reads: string[] = [];
    api.objectStorage = {
      put: async () => {
        throw new Error('not used');
      },
      get: async (_organizationId, objectId) => {
        reads.push(objectId);
        return {
          ref: {
            organizationId: organizationId(config.organizationId),
            objectId,
            contentType: 'image/png',
            size: 8,
            sha256: 'a'.repeat(64),
          },
          body: new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]),
        };
      },
      delete: async () => undefined,
    };
    const app = createApp(api);
    const url = (slug: string, objectId: string) =>
      `/public/organizations/${config.organizationId}/events/${slug}/registration-assets/${objectId}`;

    expect((await app.request(url('event-a', privateImage))).status).toBe(404);
    expect((await app.request(url('event-a', logoB))).status).toBe(404);
    expect(reads).toEqual([]);
    const allowed = await app.request(url('event-a', logoA));
    expect(allowed.status).toBe(200);
    expect(allowed.headers.get('content-type')).toContain('image/png');
    expect(reads).toEqual([logoA]);
  });

  it('accepts custom-field uploads only for configured file fields and returns a one-time upload token', async () => {
    const api = deps();
    const objectId = crypto.randomUUID();
    const registered: unknown[] = [];
    let writes = 0;
    api.publicRegistration = testRegistration(
      {
        getForm: async () => ({
          registrationFormConfig: {
            ...defaultRegistrationFormConfig,
            customFields: [
              {
                key: 'vehicle_photo',
                type: 'file',
                required: true,
                label: { de: 'Bild', en: 'Photo' },
              },
            ],
          },
        }),
        registerCustomFieldUpload: async (...args) => {
          registered.push(args);
          return true;
        },
        submit: async () => ({ accepted: true }),
        verify: async () => false,
      },
      createInMemoryRegistrationRateLimiter(),
    );
    api.objectStorage = {
      put: async ({ organizationId, body, contentType }) => {
        writes++;
        return {
          organizationId,
          objectId,
          size: body.byteLength,
          contentType,
          sha256: 'a'.repeat(64),
        };
      },
      head: async () => null,
      get: async () => null,
      delete: async () => undefined,
    };
    const form = new FormData();
    form.set(
      'file',
      new Blob([new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10])], {
        type: 'image/png',
      }),
      'photo.png',
    );
    const response = await createApp(api).request(
      `/public/organizations/${config.organizationId}/events/event/registration/custom-fields/vehicle_photo/upload`,
      { method: 'POST', body: form },
      { incoming: { socket: { remoteAddress: '192.0.2.1' } } },
    );
    expect(response.status).toBe(201);
    expect(await response.json()).toMatchObject({ objectId });
    expect(registered).toHaveLength(1);
    expect((registered[0] as unknown[])[2]).toBe('vehicle_photo');
    expect((registered[0] as unknown[])[4]).toMatch(/^[a-f0-9]{64}$/);
    const rejected = await createApp(api).request(
      `/public/organizations/${config.organizationId}/events/event/registration/custom-fields/private_photo/upload`,
      { method: 'POST', body: form },
      { incoming: { socket: { remoteAddress: '192.0.2.1' } } },
    );
    expect(rejected.status).toBe(404);
    expect(writes).toBe(1);
    expect(registered).toHaveLength(1);
  });

  it('keeps custom field files private unless bound to a tenant event entry', async () => {
    const api = deps();
    api.memberships = {
      resolvePermissions: async () => new Set(['entry:read']),
    };
    let reads = 0;
    api.publicRegistration = testRegistration(
      {
        getForm: async () => null,
        submit: async () => ({ accepted: true }),
        verify: async () => false,
        canDownloadCustomFieldUpload: async () => false,
      },
      createInMemoryRegistrationRateLimiter(),
    );
    api.objectStorage = {
      put: async () => {
        throw new Error('not used');
      },
      get: async () => {
        reads++;
        return null;
      },
      delete: async () => undefined,
    };
    const response = await createApp(api).request(
      `/admin/events/${crypto.randomUUID()}/registration-form-uploads/${crypto.randomUUID()}`,
    );
    expect(response.status).toBe(404);
    expect(reads).toBe(0);
  });

  it('requires organization update permission before registration asset uploads', async () => {
    const api = deps();
    api.memberships = {
      resolvePermissions: async () => new Set(['organization:read']),
    };
    let writes = 0;
    api.objectStorage = {
      put: async () => {
        writes++;
        throw new Error('unexpected');
      },
      head: async () => null,
      get: async () => null,
      delete: async () => undefined,
    };
    const form = new FormData();
    form.set('kind', 'logoLight');
    form.set('file', new Blob(['fake'], { type: 'image/png' }), 'logo.png');
    const response = await createApp(api).request(
      '/admin/organization/registration-assets',
      { method: 'POST', body: form },
    );
    expect(response.status).toBe(403);
    expect(writes).toBe(0);
  });
  it('reads defaults and records actor-scoped audited setting updates', async () => {
    const api = deps();
    let settings: RegistrationSettings = {
      sharedContactEmail: 'allowed',
      minimumAge: null,
      guardianRequiredBelowAge: 18,
      maximumClassesPerGroup: 8,
    };
    let actor = '';
    api.registrationSettings = {
      get: async () => settings,
      update: async (_context, next, by) => {
        settings = next;
        actor = by;
        return settings;
      },
    };
    const app = createApp(api);
    const get = await app.request('/admin/organization/registration-settings');
    expect(get.status).toBe(200);
    expect(await get.json()).toMatchObject({
      sharedContactEmail: 'allowed',
      guardianRequiredBelowAge: 18,
    });
    const update = await app.request(
      '/admin/organization/registration-settings',
      {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          sharedContactEmail: 'disallowed',
          minimumAge: 16,
          guardianRequiredBelowAge: 18,
          maximumClassesPerGroup: 5,
        }),
      },
    );
    expect(update.status).toBe(200);
    expect(settings.sharedContactEmail).toBe('disallowed');
    expect(actor).toBe('test|user');
    expect(
      (
        await app.request('/admin/organization/registration-settings', {
          method: 'PATCH',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ ...settings, extra: true }),
        })
      ).status,
    ).toBe(400);
  });

  it('does not trust spoofed client forwarding headers for registration rate limits', async () => {
    const api = deps();
    api.publicRegistration = testRegistration(
      {
        getForm: async () => ({ event: { name: 'Demo' } }),
        submit: async () => ({ accepted: true }),
        verify: async () => false,
      },
      {
        consume: async (clientIdentity, scopes) => {
          observed.push(
            `${clientIdentity}:${scopes.map((scope) => scope.key).join(',')}`,
          );
          return { allowed: true, retryAfterMs: 0 };
        },
      },
    );
    const observed: string[] = [];
    const app = createApp(api);
    const path = `/public/organizations/${config.organizationId}/events/event/registration/submissions`;
    for (const value of ['192.0.2.1', '198.51.100.2', '203.0.113.3']) {
      const response = await app.request(
        path,
        {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            'cf-connecting-ip': value,
            'x-real-ip': value,
            'x-forwarded-for': value,
          },
          body: JSON.stringify({
            submissionId: '10000000-0000-4000-8000-000000000099',
            formVersion: '1.0',
            language: 'en',
            eventSlug: 'event',
            person: {
              firstName: 'Test',
              lastName: 'Driver',
              email: 'test@example.test',
              dateOfBirth: '2000-01-01',
            },
            entries: [
              {
                classId: '20000000-0000-4000-8000-000000000099',
                vehicle: {
                  make: 'Maker',
                  model: 'Model',
                  year: 2020,
                  registration: null,
                },
              },
            ],
            consents: [
              {
                key: 'terms',
                version: 'v1',
                hash: 'a'.repeat(64),
                accepted: true,
              },
            ],
          }),
        },
        { incoming: { socket: { remoteAddress: '203.0.113.10' } } },
      );
      expect(response.status).toBe(202);
    }
    expect(observed).toEqual(
      Array(3).fill(
        `203.0.113.10:organization:${config.organizationId},event:${config.organizationId}:event`,
      ),
    );
  });

  it('rejects matching registration participants before submitting', async () => {
    let submitted = false;
    const api = deps();
    api.publicRegistration = testRegistration(
      {
        submit: async () => {
          submitted = true;
          return { accepted: true };
        },
      },
      { consume: async () => ({ allowed: true, retryAfterMs: 0 }) },
    );
    const response = await createApp(api).request(
      '/public/organizations/' +
        config.organizationId +
        '/events/event/registration/submissions',
      {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          submissionId: '10000000-0000-4000-8000-000000000099',
          formVersion: '1.0',
          language: 'de',
          eventSlug: 'event',
          person: {
            firstName: 'Anna',
            lastName: 'Fahrer',
            email: 'anna@example.test',
            phone: '+49 1234',
            emergencyContactName: '  Ánna Fahrer ',
            emergencyContactPhone: '0049 1234',
          },
          entries: [
            {
              classId: '20000000-0000-4000-8000-000000000099',
              vehicle: {
                make: 'NSU',
                model: 'TT',
                year: 1970,
                registration: null,
              },
              passenger: { firstName: 'anna', lastName: 'fahrer' },
            },
          ],
          consents: [
            {
              key: 'terms',
              version: 'v1',
              hash: 'a'.repeat(64),
              accepted: true,
            },
          ],
        }),
      },
      { incoming: { socket: { remoteAddress: '203.0.113.10' } } },
    );
    expect(response.status).toBe(422);
    expect(await response.json()).toMatchObject({
      error: 'distinct_participants',
      violations: [
        'emergencyContactMatchesDriver',
        'emergencyPhoneMatchesDriver',
        'passengerMatchesDriver',
        'passengerMatchesEmergencyContact',
      ],
    });
    expect(submitted).toBe(false);
  });

  it('uses forwarded identities only behind a configured trusted proxy', async () => {
    const api = deps();
    api.config = { ...config, TRUSTED_PROXIES: ['10.0.0.0/8'] };
    api.publicRegistration = testRegistration(
      {
        getForm: async () => ({ event: { name: 'Demo' } }),
        submit: async () => ({ accepted: true }),
        verify: async () => false,
      },
      {
        consume: async (clientIdentity) => {
          observed.push(clientIdentity);
          return { allowed: true, retryAfterMs: 0 };
        },
      },
    );
    const observed: string[] = [];
    const app = createApp(api);
    await app.request(
      `/public/organizations/${config.organizationId}/events/event/registration/submissions`,
      {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-forwarded-for': '203.0.113.99, 198.51.100.1, 10.0.0.2',
        },
        body: JSON.stringify({
          submissionId: '10000000-0000-4000-8000-000000000099',
          formVersion: '1.0',
          language: 'en',
          eventSlug: 'event',
          person: {
            firstName: 'Test',
            lastName: 'Driver',
            email: 'test@example.test',
            dateOfBirth: '2000-01-01',
          },
          entries: [
            {
              classId: '20000000-0000-4000-8000-000000000099',
              vehicle: {
                make: 'Maker',
                model: 'Model',
                year: 2020,
                registration: null,
              },
            },
          ],
          consents: [
            {
              key: 'terms',
              version: 'v1',
              hash: 'a'.repeat(64),
              accepted: true,
            },
          ],
        }),
      },
      { incoming: { socket: { remoteAddress: '10.0.0.8' } } },
    );
    expect(observed).toEqual(['198.51.100.1']);
  });

  it('fails closed without a connection identity and requires shared storage in Cloud', async () => {
    const api = deps();
    api.publicRegistration = testRegistration(
      {
        getForm: async () => ({ event: { name: 'Demo' } }),
        submit: async () => ({ accepted: true }),
        verify: async () => false,
      },
      createInMemoryRegistrationRateLimiter(),
    );
    const app = createApp(api);
    const response = await app.request(
      `/public/organizations/${config.organizationId}/events/event/registration/submissions`,
      {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({}),
      },
    );
    expect(response.status).toBe(503);

    api.config = { deploymentMode: 'cloud' };
    expect(() => createApp(api)).toThrow(
      /shared persistent rate-limit storage/,
    );
  });

  it('rate-limits resume and verification endpoints through the configured port', async () => {
    const consumed: string[] = [];
    const limiter = {
      persistence: 'process' as const,
      consume: async (
        _clientIdentity: string,
        scopes: readonly { key: string }[],
      ) => {
        consumed.push(...scopes.map((scope) => scope.key));
        return { allowed: false, retryAfterMs: 2000 };
      },
    };
    const api = deps();
    api.publicRegistration = testRegistration(
      {
        resumeDraft: async () => null,
        verify: async () => false,
      },
      limiter,
    );
    const app = createApp(api);
    const remote = { incoming: { socket: { remoteAddress: '192.0.2.44' } } };
    const resume = await app.request(
      '/public/registration/resume',
      {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ token: 'resume-token' }),
      },
      remote,
    );
    expect(resume.status).toBe(429);
    expect(resume.headers.get('retry-after')).toBe('2');
    const verify = await app.request(
      '/public/registration/verify',
      {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ token: 'verify-token' }),
      },
      remote,
    );
    expect(verify.status).toBe(429);
    expect(verify.headers.get('retry-after')).toBe('2');
    expect(consumed).toEqual([
      'endpoint:registration-resume',
      'endpoint:registration-verify',
    ]);
  });

  it('separates organization and event budgets across clients and tenants with retry guidance', async () => {
    let now = 1_000;
    const limiter = createInMemoryRegistrationRateLimiter({ now: () => now });
    const firstTenant = deps();
    firstTenant.config = {
      ...config,
      PUBLIC_REGISTRATION_ORG_LIMIT: 2,
      PUBLIC_REGISTRATION_EVENT_LIMIT: 1,
      PUBLIC_REGISTRATION_WINDOW_SECONDS: 60,
    };
    firstTenant.publicRegistration = testRegistration(
      {
        getForm: async () => ({ event: { name: 'Demo' } }),
        submit: async () => ({ accepted: true }),
        verify: async () => false,
      },
      limiter,
    );
    const secondOrgId = '10000000-0000-4000-8000-000000000002';
    const secondTenant = {
      ...firstTenant,
      config: { ...firstTenant.config, organizationId: secondOrgId },
    };
    const firstApp = createApp(firstTenant);
    const secondApp = createApp(secondTenant);
    let submissionId = 0;
    const submit = (
      app: ReturnType<typeof createApp>,
      orgId: string,
      slug: string,
      remoteAddress: string,
    ) =>
      app.request(
        `/public/organizations/${orgId}/events/${slug}/registration/submissions`,
        {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            submissionId: `10000000-0000-4000-8000-${String(++submissionId).padStart(12, '0')}`,
            formVersion: '1.0',
            language: 'en',
            eventSlug: slug,
            person: {
              firstName: 'Test',
              lastName: 'Driver',
              email: 'test@example.test',
              dateOfBirth: '2000-01-01',
            },
            entries: [
              {
                classId: '20000000-0000-4000-8000-000000000099',
                vehicle: {
                  make: 'Maker',
                  model: 'Model',
                  year: 2020,
                  registration: null,
                },
              },
            ],
            consents: [
              {
                key: 'terms',
                version: 'v1',
                hash: 'a'.repeat(64),
                accepted: true,
              },
            ],
          }),
        },
        { incoming: { socket: { remoteAddress } } },
      );
    const clientA = '192.0.2.1';
    const clientB = '192.0.2.2';
    expect(
      (await submit(firstApp, config.organizationId, 'event', clientA)).status,
    ).toBe(202);
    const eventBurst = await submit(
      firstApp,
      config.organizationId,
      'event',
      clientA,
    );
    expect(eventBurst.status).toBe(429);
    expect(eventBurst.headers.get('retry-after')).toBe('60');
    expect(
      (await submit(firstApp, config.organizationId, 'other', clientA)).status,
    ).toBe(202);
    expect(
      (await submit(firstApp, config.organizationId, 'third', clientA)).status,
    ).toBe(429);
    expect(
      (await submit(firstApp, config.organizationId, 'event', clientB)).status,
    ).toBe(202);
    expect(
      (await submit(secondApp, secondOrgId, 'event', clientA)).status,
    ).toBe(202);
    now += 60_001;
    expect(
      (await submit(firstApp, config.organizationId, 'event', clientA)).status,
    ).toBe(202);
  });

  it('resolves rate overrides by trusted organization/event, with event > organization > defaults', async () => {
    const defaults = {
      organizationLimit: 60,
      eventLimit: 8,
      windowSeconds: 60,
    };
    const orgOverrides = {
      organizationLimit: 21,
      eventLimit: 11,
      windowSeconds: 31,
    };
    const eventOverrides = { eventLimit: 3, windowSeconds: 9 };
    expect(
      resolveRegistrationRateLimits(defaults, orgOverrides, eventOverrides),
    ).toEqual({
      organization: { limit: 21, windowMs: 31_000 },
      event: { limit: 3, windowMs: 9_000 },
    });
    expect(resolveRegistrationRateLimits(defaults, orgOverrides, null)).toEqual(
      {
        organization: { limit: 21, windowMs: 31_000 },
        event: { limit: 11, windowMs: 31_000 },
      },
    );
    expect(resolveRegistrationRateLimits(defaults, null, null)).toEqual({
      organization: { limit: 60, windowMs: 60_000 },
      event: { limit: 8, windowMs: 60_000 },
    });

    const seen: Array<{
      organizationId: string;
      scopes: Array<{ key: string; limit: number; windowMs: number }>;
    }> = [];
    const firstOrg = deps();
    firstOrg.publicRegistration = testRegistration(
      {
        getForm: async () => null,
        submit: async () => ({}),
        verify: async () => false,
      },
      {
        consume: async (_client, scopes) => {
          seen.push({
            organizationId: scopes[0]!.key.slice('organization:'.length),
            scopes: scopes.map(({ key, limit, windowMs }) => ({
              key,
              limit,
              windowMs,
            })),
          });
          return { allowed: true, retryAfterMs: 0 };
        },
      },
    );
    firstOrg.publicRegistrationRateLimits = {
      ...firstOrg.publicRegistrationRateLimits!,
      resolvePublicEvent: async (context, slug) => ({
        eventId: slug,
        organization:
          context.organizationId === config.organizationId
            ? orgOverrides
            : null,
        event:
          context.organizationId === config.organizationId && slug === 'one'
            ? eventOverrides
            : null,
      }),
    };
    const firstApp = createApp(firstOrg);
    const secondOrgId = '10000000-0000-4000-8000-000000000002';
    const secondOrg = deps();
    secondOrg.config = { ...config, organizationId: secondOrgId };
    secondOrg.publicRegistration = firstOrg.publicRegistration;
    secondOrg.publicRegistrationRateLimits =
      firstOrg.publicRegistrationRateLimits;
    const secondApp = createApp(secondOrg);
    const request = (
      app: ReturnType<typeof createApp>,
      orgId: string,
      slug: string,
    ) =>
      app.request(
        `/public/organizations/${orgId}/events/${slug}/registration/submissions`,
        {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          // Client-supplied override-shaped data is not part of the policy path.
          body: JSON.stringify({ eventSlug: slug, rateLimit: { limit: 1 } }),
        },
        { incoming: { socket: { remoteAddress: '192.0.2.44' } } },
      );
    expect((await request(firstApp, config.organizationId, 'one')).status).toBe(
      400,
    );
    expect((await request(firstApp, config.organizationId, 'two')).status).toBe(
      400,
    );
    expect((await request(secondApp, secondOrgId, 'one')).status).toBe(400);
    expect(seen).toEqual([
      {
        organizationId: config.organizationId,
        scopes: [
          {
            key: `organization:${config.organizationId}`,
            limit: 21,
            windowMs: 31_000,
          },
          {
            key: `event:${config.organizationId}:one`,
            limit: 3,
            windowMs: 9_000,
          },
        ],
      },
      {
        organizationId: config.organizationId,
        scopes: [
          {
            key: `organization:${config.organizationId}`,
            limit: 21,
            windowMs: 31_000,
          },
          {
            key: `event:${config.organizationId}:two`,
            limit: 11,
            windowMs: 31_000,
          },
        ],
      },
      {
        organizationId: secondOrgId,
        scopes: [
          {
            key: `organization:${secondOrgId}`,
            limit: 60,
            windowMs: 60_000,
          },
          {
            key: `event:${secondOrgId}:one`,
            limit: 8,
            windowMs: 60_000,
          },
        ],
      },
    ]);
  });

  it('validates and tenant-scopes the rate-override management endpoints', async () => {
    const api = deps();
    api.memberships = {
      resolvePermissions: async () =>
        new Set([
          'organization:read',
          'organization:update',
          'event:read',
          'event:write',
        ]),
    };
    const app = createApp(api);
    const base = '/admin/organization/public-registration-rate-limits';
    expect((await app.request(base)).status).toBe(200);
    expect(
      await app.request(base, {
        method: 'PUT',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ organizationLimit: 0 }),
      }),
    ).toMatchObject({ status: 400 });
    expect(
      (
        await app.request(
          `/admin/events/${foreignEventId}/public-registration-rate-limits`,
          {
            method: 'PUT',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ eventLimit: 100_001 }),
          },
        )
      ).status,
    ).toBe(400);
    const valid = await app.request(base, {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ organizationLimit: 24, eventLimit: 6 }),
    });
    expect(valid.status).toBe(200);
    expect(await valid.json()).toEqual({
      organizationLimit: 24,
      eventLimit: 6,
    });
    expect(
      (
        await app.request(
          `/admin/events/${foreignEventId}/public-registration-rate-limits`,
        )
      ).status,
    ).toBe(404);
  });

  it('uses generic public verification responses and rate-limits by IP and event', async () => {
    const api = deps();
    api.publicRegistration = testRegistration(
      {
        getForm: async () => ({ event: { name: 'Demo' } }),
        submit: async () => ({ accepted: true }),
        verify: async () => false,
      },
      {
        consume: async () => ({ allowed: true, retryAfterMs: 0 }),
      },
    );
    const app = createApp(api);
    const form = await app.request(
      `/public/organizations/${config.organizationId}/events/event/registration/form`,
    );
    expect(form.status).toBe(200);
    expect((await form.json()).form.version).toBe('1.0');
    const registration = {
      submissionId: '10000000-0000-4000-8000-000000000099',
      formVersion: '1.0',
      language: 'en',
      eventSlug: 'event',
      person: {
        firstName: 'Test',
        lastName: 'Driver',
        email: 'test@example.test',
        dateOfBirth: '2000-01-01',
      },
      entries: [
        {
          classId: '20000000-0000-4000-8000-000000000099',
          vehicle: {
            make: 'Maker',
            model: 'Model',
            year: 2020,
            registration: null,
          },
        },
      ],
      consents: [
        { key: 'terms', version: 'v1', hash: 'a'.repeat(64), accepted: true },
      ],
    };
    const submitted = await app.request(
      `/public/organizations/${config.organizationId}/events/event/registration/submissions`,
      {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(registration),
      },
      { incoming: { socket: { remoteAddress: '192.0.2.1' } } },
    );
    expect(submitted.status).toBe(202);
    expect(await submitted.json()).toEqual({ accepted: true });
    const invalid = await app.request('/public/registration/verify', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ token: 'not-a-token' }),
    });
    expect(await invalid.json()).toEqual({ verified: false });
    const forbiddenTenant = await app.request(
      '/public/organizations/20000000-0000-4000-8000-000000000001/events/event/registration/form',
    );
    expect(forbiddenTenant.status).toBe(404);
    const invalidPayload = await app.request(
      `/public/organizations/${config.organizationId}/events/event/registration/submissions`,
      {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ unexpected: true }),
      },
      { incoming: { socket: { remoteAddress: '192.0.2.1' } } },
    );
    expect(invalidPayload.status, await invalidPayload.clone().text()).toBe(
      400,
    );
    let now = 1000;
    const limiter = createInMemoryRegistrationRateLimiter({
      limit: 1,
      windowMs: 100,
      now: () => now,
    });
    const scopes = [
      { key: 'organization:org', limit: 2, windowMs: 100 },
      { key: 'event:org:event', limit: 1, windowMs: 100 },
    ];
    expect((await limiter.consume('192.0.2.5', scopes)).allowed).toBe(true);
    expect((await limiter.consume('192.0.2.5', scopes)).allowed).toBe(false);
    expect(
      (
        await limiter.consume('192.0.2.5', [
          scopes[0]!,
          { ...scopes[1]!, key: 'event:org:other' },
        ])
      ).allowed,
    ).toBe(true);
    now += 101;
    expect((await limiter.consume('192.0.2.5', scopes)).allowed).toBe(true);
  });

  it('requires event:write to change versioned event consent text and rejects wrong hashes', async () => {
    const api = deps();
    api.memberships = {
      resolvePermissions: async () => new Set(['event:read', 'event:write']),
    };
    const records: string[] = [];
    api.eventConsents = {
      get: async () => [],
      update: async (_context, _eventId, terms, actor) => {
        records.push(`${terms.length}:${actor}`);
        return terms;
      },
    };
    const hash = await import('node:crypto').then(({ createHash }) =>
      createHash('sha256').update('Terms').digest('hex'),
    );
    const app = createApp(api);
    const good = await app.request(`/admin/events/${foreignEventId}/consents`, {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        terms: [
          {
            key: 'terms',
            version: '2026-1',
            language: 'en',
            text: 'Terms',
            hash,
          },
        ],
      }),
    });
    expect(good.status).toBe(200);
    expect(records[0]).toContain('test|user');
    const bad = await app.request(`/admin/events/${foreignEventId}/consents`, {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        terms: [
          {
            key: 'terms',
            version: '2026-1',
            language: 'en',
            text: 'Terms',
            hash: '0'.repeat(64),
          },
        ],
      }),
    });
    expect(bad.status).toBe(400);
  });
});

describe('registration workflow admin routes', () => {
  it('validates, authorizes and scopes organization and event workflow revisions', async () => {
    const { defaultEntryWorkflow } = await import('@nennbox/core');
    const stored = {
      id: 'rev1',
      organizationId: organizationId(config.organizationId),
      eventId: null,
      version: 1,
      workflow: defaultEntryWorkflow,
    };
    const api = deps();
    api.memberships = {
      resolvePermissions: async () =>
        new Set([
          'organization:read',
          'organization:update',
          'event:read',
          'event:write',
        ]),
    };
    const calls: string[] = [];
    api.entryWorkflows = {
      getPinnedForEntry: async () => stored,
      getOrganization: async () => stored,
      getEffective: async (_ctx, eventId) =>
        eventId === foreignEventId
          ? null
          : { ...stored, eventId, workflow: stored.workflow },
      setOrganization: async (_ctx, workflow, actor, reason) => {
        calls.push(`org:${actor}:${reason}`);
        return { ...stored, workflow, version: 2 };
      },
      setEvent: async (_ctx, eventId, workflow, actor, reason) => {
        if (eventId === foreignEventId) return null;
        calls.push(`event:${eventId}:${actor}:${reason}`);
        return { ...stored, eventId, workflow, version: 2 };
      },
    };
    const app = createApp(api);
    let response = await app.request(
      '/admin/organization/registration-workflow',
    );
    expect(response.status).toBe(200);
    response = await app.request('/admin/organization/registration-workflow', {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        workflow: stored.workflow,
        reason: 'Policy update',
      }),
    });
    expect(response.status).toBe(200);
    expect(calls[0]).toContain('org:test|user:Policy update');
    response = await app.request(
      `/admin/events/${foreignEventId}/registration-workflow`,
    );
    expect(response.status).toBe(404);
    const withoutPreview = await app.request(
      `/admin/events/${foreignEventId}/registration-workflow`,
      {
        method: 'PUT',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          workflow: stored.workflow,
          reason: 'Unconfirmed activation',
        }),
      },
    );
    expect(withoutPreview.status).toBe(400);
    expect(calls).toHaveLength(1);
    response = await app.request(
      `/admin/events/${foreignEventId}/registration-workflow`,
      {
        method: 'PUT',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          workflow: stored.workflow,
          reason: 'Event override',
          expectedRevisionId: crypto.randomUUID(),
          migration: {
            statusMapping: {},
            expectedAffectedEntries: 0,
            expectedFingerprint: 'a'.repeat(64),
          },
        }),
      },
    );
    expect(response.status).toBe(404);
    response = await app.request('/admin/organization/registration-workflow', {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        workflow: { ...stored.workflow, transitions: [] },
        reason: 'bad',
      }),
    });
    expect(response.status).toBe(400);
  });

  it('requires explicit workflow permissions', async () => {
    const api = deps();
    api.entryWorkflows = {
      getOrganization: async () => null,
      getPinnedForEntry: async () => null,
      getEffective: async () => null,
      setOrganization: async () => {
        throw new Error('unexpected');
      },
      setEvent: async () => null,
    };
    api.memberships = {
      resolvePermissions: async () => new Set(['event:read']),
    };
    expect(
      (
        await createApp(api).request(
          '/admin/organization/registration-workflow',
        )
      ).status,
    ).toBe(403);
    expect(
      (
        await createApp(api).request(
          '/admin/organization/registration-workflow',
          {
            method: 'PUT',
            headers: { 'content-type': 'application/json' },
            body: '{}',
          },
        )
      ).status,
    ).toBe(403);
  });
});

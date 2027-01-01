import { describe, expect, it } from 'vitest';
import { PNG } from 'pngjs';
import { Hono } from 'hono';
import { createRequestContext, organizationId } from '@nennbox/core';
import type { ObjectStorageProvider } from '@nennbox/core';
import type { ApiRoutesContext } from './routes/context.js';
import { createMemberGuard } from './routes/guard.js';
import {
  registerRegistrationAssetRoutes,
  registerPublicAssetRoute,
} from './routes/appearance-assets.js';
import { defaultRegistrationFormConfig } from '@nennbox/contracts';
import { testRegistration } from './testing.js';

const tenant = '10000000-0000-4000-8000-000000000001';
const eventId = '20000000-0000-4000-8000-000000000001';
const objectId = '30000000-0000-4000-8000-000000000001';
function fixture(
  permissions = ['organization:update', 'event:write'],
  eventExists = true,
  eventScoped = false,
) {
  const app = new Hono();
  const context = createRequestContext({
    deploymentMode: 'community',
    organizationId: organizationId(tenant),
    permissions: new Set(permissions),
    capabilities: new Set(),
    correlationId: 'appearance',
    ...(eventScoped ? { eventIds: [eventId] } : {}),
  });
  const writes: unknown[] = [];
  const reads: unknown[] = [];
  const body = PNG.sync.write(new PNG({ width: 192, height: 192 }));
  const storage: ObjectStorageProvider = {
    put: async (value) => {
      writes.push(value);
      return {
        organizationId: value.organizationId,
        objectId,
        contentType: value.contentType,
        size: value.body.length,
        sha256: 'a'.repeat(64),
      };
    },
    get: async (organizationId, id) => {
      reads.push([organizationId, id]);
      return {
        ref: {
          organizationId,
          objectId: id,
          contentType: 'image/png',
          size: body.length,
          sha256: 'a'.repeat(64),
        },
        body,
      };
    },
    delete: async () => undefined,
  };
  const routes = {
    app,
    requireMember: createMemberGuard(async () => context),
    resolvePublicContext: async () => context,
    deps: {
      registrationFormConfigs: {
        getEvent: async (_ctx: unknown, id: string) =>
          eventExists && id === eventId ? {} : null,
      },
    },
  } as unknown as ApiRoutesContext;
  registerRegistrationAssetRoutes(routes, storage);
  registerPublicAssetRoute(
    routes,
    storage,
    testRegistration({
      getForm: async (_ctx, slug) =>
        slug === 'event'
          ? {
              registrationFormConfig: {
                ...defaultRegistrationFormConfig,
                branding: {
                  ...defaultRegistrationFormConfig.branding,
                  iconObjectId: objectId,
                },
              },
            }
          : null,
      submit: async () => ({}),
      verify: async () => false,
    }).service,
  );
  const upload = (
    path: string,
    data: Uint8Array = body,
    type = 'image/png',
  ) => {
    const form = new FormData();
    form.set('kind', 'icon');
    form.set('file', new Blob([Buffer.from(data)], { type }), 'icon.png');
    return app.request(path, { method: 'POST', body: form });
  };
  return { app, writes, reads, upload };
}
describe('appearance asset routes', () => {
  it('stores club icons only in the authenticated tenant', async () => {
    const { upload, writes } = fixture();
    const response = await upload(
      '/admin/organization/registration-assets?organizationId=foreign',
    );
    expect(response.status).toBe(201);
    expect(await response.json()).toMatchObject({
      objectId,
      contentType: 'image/png',
    });
    expect(writes).toEqual([
      expect.objectContaining({ organizationId: tenant }),
    ]);
  });
  it('allows event writers without club-setting permission only on their event route', async () => {
    const { upload, writes } = fixture(['event:write']);
    expect(
      (await upload('/admin/organization/registration-assets')).status,
    ).toBe(403);
    expect(
      (await upload('/admin/events/' + eventId + '/registration-assets'))
        .status,
    ).toBe(201);
    expect(writes).toHaveLength(1);
  });
  it('denies read-only users before touching storage', async () => {
    const { upload, writes } = fixture(['organization:read', 'event:read']);
    for (const path of [
      '/admin/organization/registration-assets',
      '/admin/events/' + eventId + '/registration-assets',
    ])
      expect((await upload(path)).status).toBe(403);
    expect(writes).toEqual([]);
  });
  it('denies absent or foreign events before touching storage', async () => {
    const { upload, writes } = fixture(['event:write'], false);
    expect(
      (await upload('/admin/events/' + eventId + '/registration-assets'))
        .status,
    ).toBe(404);
    expect(
      (await upload('/admin/events/not-a-uuid/registration-assets')).status,
    ).toBe(404);
    expect(writes).toEqual([]);
  });
  it('rejects invalid files without writes', async () => {
    const { upload, writes } = fixture();
    const path = '/admin/organization/registration-assets';
    expect(
      (
        await upload(
          path,
          Buffer.from('<svg onload="alert(1)"/>'),
          'image/svg+xml',
        )
      ).status,
    ).toBe(400);
    expect((await upload(path, Buffer.from('fake'))).status).toBe(400);
    expect((await upload(path, Buffer.alloc(0))).status).toBe(413);
    expect((await upload(path, Buffer.alloc(1_000_001))).status).toBe(413);
    expect(writes).toEqual([]);
  });
  it('serves referenced event icons with non-executable delivery headers only', async () => {
    const { app, reads } = fixture();
    const path =
      '/public/organizations/' + tenant + '/events/event/registration-assets/';
    expect((await app.request(path + crypto.randomUUID())).status).toBe(404);
    expect(
      (await app.request(path.replace(tenant, eventId) + objectId)).status,
    ).toBe(404);
    expect(reads).toEqual([]);
    const response = await app.request(path + objectId);
    expect(response.status).toBe(200);
    expect(response.headers.get('x-content-type-options')).toBe('nosniff');
    expect(response.headers.get('content-security-policy')).toContain(
      'sandbox',
    );
    expect(reads).toEqual([[tenant, objectId]]);
  });
});

it('keeps tenant-only asset storage closed for assigned event administrators', async () => {
  const { upload, writes } = fixture(
    ['organization:update', 'event:write'],
    true,
    true,
  );
  for (const path of [
    '/admin/organization/registration-assets',
    '/admin/events/' + eventId + '/registration-assets',
  ]) {
    expect((await upload(path)).status).toBe(404);
    expect(writes).toEqual([]);
  }
});

import { Hono } from 'hono';
import { defaultRegistrationFormConfig } from '@nennbox/contracts';
import { expect, it, vi } from 'vitest';
import { createRequestContext, organizationId } from '@nennbox/core';
import { registerRegistrationPreviewRoutes } from './routes/registration-preview.js';
import { createMemberGuard } from './routes/guard.js';
import type { ApiRoutesContext } from './routes/context.js';
const tenant = '10000000-0000-4000-8000-000000000001';
function fixture(permissions: string[] | null) {
  const app = new Hono();
  const context = createRequestContext({
    deploymentMode: 'community',
    organizationId: organizationId(tenant),
    correlationId: '430',
    permissions: new Set(permissions ?? []),
    capabilities: new Set(),
  });
  const read = vi.fn(async () => ({
    event: { name: 'Draft' },
    registrationFormConfig: {},
  }));
  const getObject = vi.fn<
    (
      organizationId: string,
      id: string,
    ) => Promise<{ ref: { contentType: string }; body: Uint8Array }>
  >(async () => ({
    ref: { contentType: 'image/png' },
    body: new Uint8Array([1, 2, 3]),
  }));
  registerRegistrationPreviewRoutes({
    app,
    requireMember: createMemberGuard(async () =>
      permissions === null ? null : context,
    ),
    deps: {
      registrationPreview: { getPreviewForm: read },
      objectStorage: { get: getObject },
    },
  } as unknown as ApiRoutesContext);
  return { app, read, getObject };
}
const path = '/admin/events/by-slug/draft/registration-preview';
it('requires a staff member with the same event read permission as settings, including assets', async () => {
  for (const suffix of ['', '/assets/unknown']) {
    for (const [permissions, status] of [
      [null, 401],
      [[], 403],
    ] as const) {
      const { app, read } = fixture(
        permissions === null ? null : [...permissions],
      );
      expect((await app.request(path + suffix)).status).toBe(status);
      expect(read).not.toHaveBeenCalled();
    }
  }
});
it('is private, read-only and disables payment availability', async () => {
  const { app, read } = fixture(['event:read']);
  const response = await app.request(path);
  expect(response.status).toBe(200);
  expect(response.headers.get('cache-control')).toBe('private, no-store');
  expect(await response.json()).toMatchObject({
    event: { name: 'Draft' },
    onlinePaymentAvailable: false,
    bankTransferAvailable: false,
  });
  expect(read.mock.calls).toHaveLength(1);
  expect((await app.request(path, { method: 'POST' })).status).toBe(404);
  expect((await app.request(path + '/assets/unrelated')).status).toBe(404);
});
it('delivers only event-referenced branding images from the authorized tenant without public caching', async () => {
  const { app, read, getObject } = fixture(['event:read']);
  const picture = '30000000-0000-4000-8000-000000000001';
  read.mockResolvedValue({
    event: { name: 'Draft' },
    registrationFormConfig: {
      branding: {
        ...defaultRegistrationFormConfig.branding,
        iconObjectId: picture,
      },
    },
  });
  expect((await app.request(path + '/assets/unrelated')).status).toBe(404);
  expect(getObject).not.toHaveBeenCalled();
  const response = await app.request(path + '/assets/' + picture);
  expect(response.status).toBe(200);
  expect(getObject).toHaveBeenCalledWith(tenant, picture);
  expect(response.headers.get('cache-control')).toBe('private, no-store');
  expect(response.headers.get('content-type')).toBe('image/png');
  expect(response.headers.get('x-content-type-options')).toBe('nosniff');
  expect(response.headers.get('content-security-policy')).toContain('sandbox');
});

import { Hono } from 'hono';
import { expect, it } from 'vitest';
import { createRequestContext, organizationId } from '@nennbox/core';
import { defaultRegistrationFormConfig as defaults } from '@nennbox/contracts';
import { registerRuntimeBootstrapRoute } from './routes/runtime-bootstrap.js';
import type { ApiRoutesContext } from './routes/context.js';
const tenant = '10000000-0000-4000-8000-000000000001';
const icon = '30000000-0000-4000-8000-000000000001';
const logo = '30000000-0000-4000-8000-000000000002';
function fixture() {
  const app = new Hono();
  const context = createRequestContext({
    deploymentMode: 'community',
    organizationId: organizationId(tenant),
    permissions: new Set(),
    capabilities: new Set(),
    correlationId: 'appearance',
  });
  const routes = {
    app,
    resolvePublicContext: async () => context,
    deps: {
      canonicalOrigin: async () => 'https://club.example.test',
      organizations: {
        getById: async () => ({
          id: tenant,
          slug: 'club',
          name: 'Club',
          status: 'active',
          locale: 'de',
          contactEmail: null,
        }),
      },
      paymentRecipients: { get: async () => null },
      registrationFormConfigs: {
        getOrganization: async () => ({
          ...defaults,
          branding: {
            ...defaults.branding,
            primaryColor: '#663399',
            iconObjectId: icon,
            logoDarkObjectId: logo,
          },
        }),
      },
      publicRegistration: {
        service: {
          getForm: async (_context: unknown, slug: string) =>
            slug === 'race'
              ? {
                  registrationFormConfig: {
                    branding: {
                      ...defaults.branding,
                      primaryColor: '#123456',
                      iconObjectId: icon,
                      logoDarkObjectId: logo,
                    },
                  },
                }
              : null,
        },
      },
    },
  } as unknown as ApiRoutesContext;
  registerRuntimeBootstrapRoute(routes);
  return app;
}
it('uses the saved club colours instead of static installation defaults', async () => {
  const result = await (await fixture().request('/runtime/bootstrap')).json();
  expect(result.branding.primaryColor).toBe('#663399');
  expect(result.branding.iconUrl).toBeNull();
});
it('resolves event branding and only event-referenced public asset URLs', async () => {
  const result = await (
    await fixture().request('/runtime/bootstrap?event=race')
  ).json();
  expect(result.branding.primaryColor).toBe('#123456');
  expect(result.branding.iconUrl).toBe(
    'https://club.example.test/public/organizations/' +
      tenant +
      '/events/race/registration-assets/' +
      icon,
  );
  expect(result.branding.logoUrl).toContain(logo);
});
it('does not expose object references for an unknown or foreign event', async () => {
  const result = await (
    await fixture().request('/runtime/bootstrap?event=foreign')
  ).json();
  expect(result.branding.iconUrl).toBeNull();
  expect(result.branding.logoUrl).toBeNull();
});

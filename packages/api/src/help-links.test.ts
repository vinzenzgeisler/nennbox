import { expect, it } from 'vitest';
import { HelpLinksSchema } from '@nennbox/contracts';
import { organizationId } from '@nennbox/core';
import { loadConfig } from './config.js';
import { createApp } from './app.js';
import { testDeps } from './testing.js';

const base = {
  DEPLOYMENT_MODE: 'community',
  DATABASE_URL: 'postgres://localhost/nennbox',
  COMMUNITY_ORGANIZATION_SLUG: 'club',
  COMMUNITY_ORGANIZATION_NAME: 'Club',
  COMMUNITY_ORGANIZATION_TIMEZONE: 'UTC',
  COMMUNITY_ORGANIZATION_LOCALE: 'de',
};
const envKeys = [
  'NENNBOX_HELP_DOCUMENTATION_URL',
  'NENNBOX_HELP_ISSUES_URL',
  'NENNBOX_HELP_REPOSITORY_URL',
  'NENNBOX_HELP_RELEASES_URL',
] as const;

it('defaults to official GitHub help links and accepts individual overrides', () => {
  const defaults = HelpLinksSchema.parse({});
  const config = loadConfig(base);
  expect(envKeys.map((key) => config[key])).toEqual(Object.values(defaults));
  for (const key of envKeys) {
    expect(
      loadConfig({ ...base, [key]: 'https://fork.example.test/help' })[key],
    ).toBe('https://fork.example.test/help');
  }
});
it.each([
  'javascript:alert(1)',
  'data:text/html,test',
  'file:///private',
  'not-a-url',
])('rejects unsafe help URL %s without exposing its value', (value) => {
  for (const key of envKeys) {
    expect(() => loadConfig({ ...base, [key]: value })).toThrow(
      'Invalid configuration variables: ' + key,
    );
  }
});
it('exposes default and overridden links through the runtime bootstrap', async () => {
  const id = organizationId('10000000-0000-4000-8000-000000000001');
  const deps = testDeps({
    config: { deploymentMode: 'community', organizationId: id },
    organizations: {
      update: async () => null,
      getById: async () => ({
        id,
        slug: 'club',
        name: 'Club',
        status: 'active',
        contactEmail: null,
        websiteUrl: null,
        address: null,
        imprintUrl: null,
        privacyUrl: null,
        timezone: 'UTC',
        locale: 'de',
        currency: 'EUR',
      }),
    },
    events: { getById: async () => null, listByOrganization: async () => [] },
  });
  const defaults = await createApp(deps).request('/runtime/bootstrap');
  expect((await defaults.json()).helpLinks).toEqual(HelpLinksSchema.parse({}));
  const helpLinks = HelpLinksSchema.parse({
    documentation: 'https://fork.example.test/docs',
  });
  deps.runtimeBootstrap = { configurationVersion: '1', helpLinks };
  const custom = await createApp(deps).request('/runtime/bootstrap');
  expect((await custom.json()).helpLinks).toEqual(helpLinks);
});

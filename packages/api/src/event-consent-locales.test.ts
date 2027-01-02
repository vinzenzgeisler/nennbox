import { createHash } from 'node:crypto';
import { organizationId } from '@nennbox/core';
import { expect, it, vi } from 'vitest';
import { createApp } from './app.js';
import { testDeps } from './testing.js';

const eventId = '20000000-0000-4000-8000-000000000109';
const org = {
  id: organizationId('10000000-0000-4000-8000-000000000109'),
  slug: 'legal-109h',
  name: 'Legal',
  status: 'active' as const,
  locale: 'de',
  timezone: 'UTC',
  currency: 'EUR',
  contactEmail: null,
  websiteUrl: null,
};
it.each(['de', 'en', 'cs', 'pl'] as const)(
  'retains the authored %s language at the admin consent boundary',
  async (language) => {
    const text = 'Authored legal source ' + language;
    const term = {
      key: 'participation',
      version: '1',
      language,
      text,
      hash: createHash('sha256').update(text).digest('hex'),
      required: true,
    };
    const update = vi.fn(async () => [term]);
    const app = createApp(
      testDeps({
        config: {
          deploymentMode: 'community',
          organizationId: '10000000-0000-4000-8000-000000000109',
        },
        organizations: { getById: async () => org, update: async () => org },
        events: {
          listByOrganization: async () => [],
          getById: async () => ({
            id: eventId,
            organizationId: org.id,
            slug: 'legal',
            name: 'Legal',
            status: 'draft',
            startsOn: '2030-01-01',
            endsOn: '2030-01-01',
            registrationOpensAt: null,
            registrationClosesAt: null,
            openedAt: null,
            closedAt: null,
            archivedAt: null,
          }),
        },
        authenticator: {
          authenticate: async () => ({ issuer: 'test', subject: 'legal-109h' }),
        },
        memberships: {
          resolvePermissions: async () =>
            new Set(['event:write', 'event:read']),
        },
        eventConsents: { get: async () => [term], update },
      }),
    );
    const response = await app.request(
      '/admin/events/' + eventId + '/consents',
      {
        method: 'PUT',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ terms: [term] }),
      },
    );
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ terms: [term] });
    expect(update).toHaveBeenCalledWith(
      expect.anything(),
      eventId,
      [term],
      'test|legal-109h',
    );
  },
);

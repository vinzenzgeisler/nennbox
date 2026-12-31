import { describe, expect, it, vi } from 'vitest';
import { organizationId } from '@nennbox/core';
import { createApp } from './index.js';
import { testDeps } from './testing.js';

const orgId = organizationId('10000000-0000-4000-8000-000000000109');
const eventId = '20000000-0000-4000-8000-000000000109';
const input = {
  slug: 'language-api',
  name: 'Original name',
  startsOn: '2030-06-01',
  endsOn: '2030-06-02',
};
const current = {
  ...input,
  id: eventId,
  organizationId: orgId,
  status: 'draft' as const,
  registrationOpensAt: null,
  registrationClosesAt: null,
  openedAt: null,
  closedAt: null,
  archivedAt: null,
};
const translations = {
  name: {
    en: { status: 'reviewed', text: 'English name' },
    cs: { status: 'missing' },
  },
};
const classTranslations = { en: { status: 'draft', text: 'English class' } };
const body = (value: unknown) => ({
  method: 'POST',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify(value),
});

function fixture() {
  const create = vi.fn(async (_ctx, values) => ({ ...current, ...values }));
  const update = vi.fn(async (_ctx, _id, values) => ({
    ...current,
    ...values,
  }));
  const createSetup = vi.fn(async (_ctx, values) => ({
    ...current,
    ...values.event,
  }));
  const app = createApp(
    testDeps({
      config: { deploymentMode: 'community', organizationId: orgId },
      organizations: {
        getById: async () => ({
          id: orgId,
          slug: 'language-api',
          name: 'Language test',
          status: 'active',
          contactEmail: null,
          websiteUrl: null,
          timezone: 'UTC',
          locale: 'de',
          currency: 'EUR',
        }),
        update: async () => null,
      },
      authenticator: {
        authenticate: async () => ({
          issuer: 'test',
          subject: 'event-languages-admin',
        }),
      },
      memberships: {
        resolvePermissions: async () =>
          new Set(['event:read', 'event:write', 'class:write']),
      },
      events: {
        listByOrganization: async () => [current],
        getById: async () => current,
        create,
        update,
      },
      eventSetup: { createSetup },
    }),
  );
  return { app, create, update, createSetup };
}

describe('event language HTTP contracts', () => {
  it('passes explicit languages and author translation metadata through create and patch', async () => {
    const { app, create, update } = fixture();
    const values = {
      ...input,
      languages: ['de', 'en', 'cs', 'pl'],
      translations,
    };
    const response = await app.request('/admin/events', body(values));
    expect(response.status).toBe(201);
    expect(await response.json()).toMatchObject(values);
    expect(create.mock.calls[0]?.[1]).toEqual(values);
    const patch = await app.request('/admin/events/' + eventId, {
      ...body({ languages: ['en'], translations }),
      method: 'PATCH',
    });
    expect(patch.status).toBe(200);
    expect(update.mock.calls[0]?.[2]).toEqual({
      languages: ['en'],
      translations,
    });
  });
  it('retains the old create request and does not reset languages on unrelated patches', async () => {
    const { app, create, update } = fixture();
    const response = await app.request('/admin/events', body(input));
    expect(response.status).toBe(201);
    expect((await response.json()).languages).toEqual(['de', 'en']);
    expect(create.mock.calls[0]?.[1]).toEqual(input);
    const patch = await app.request('/admin/events/' + eventId, {
      ...body({ name: 'Changed' }),
      method: 'PATCH',
    });
    expect(patch.status).toBe(200);
    expect(update.mock.calls[0]?.[2]).toEqual({ name: 'Changed' });
  });
  it.each([[], ['de', 'de'], ['fr']])(
    'rejects invalid language lists without writes %j',
    async (...languages) => {
      const { app, create } = fixture();
      expect(
        (await app.request('/admin/events', body({ ...input, languages })))
          .status,
      ).toBe(400);
      expect(create).not.toHaveBeenCalled();
    },
  );
  it('preserves event and class translations in atomic setup', async () => {
    const { app, createSetup } = fixture();
    const response = await app.request(
      '/admin/events/setup',
      body({
        event: { ...input, languages: ['en'], translations },
        classes: [
          {
            name: 'Original class',
            code: 'L',
            vehicleType: 'car',
            translations: classTranslations,
            price: {
              baseCents: 1000,
              additionalEntryAdjustmentCents: 0,
              earlyBirdDeadline: null,
              earlyBirdDiscountCents: 0,
            },
          },
        ],
        terms: [],
      }),
    );
    expect(response.status).toBe(201);
    expect(await response.json()).toMatchObject({
      languages: ['en'],
      translations,
    });
    expect(createSetup.mock.calls[0]?.[1]).toMatchObject({
      event: { languages: ['en'], translations },
      classes: [{ translations: classTranslations }],
    });
  });
});

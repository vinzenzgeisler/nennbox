import { describe, expect, it } from 'vitest';
import { createApp } from './index.js';
import { organizationId } from '@nennbox/core';
import { testDeps } from './testing.js';

const eventId = '20000000-0000-4000-8000-000000000001';
const org = {
  id: organizationId('10000000-0000-4000-8000-000000000001'),
  slug: 'demo',
  name: 'Demo',
  status: 'active' as const,
  contactEmail: null,
  websiteUrl: null,
  timezone: 'UTC',
  locale: 'de',
  currency: 'EUR',
};
const event = {
  id: eventId,
  organizationId: org.id,
  slug: 'rallye-2027',
  name: 'Rallye 2027',
  startsOn: '2027-06-01',
  endsOn: '2027-06-02',
  status: 'draft' as const,
  registrationOpensAt: null,
  registrationClosesAt: null,
  openedAt: null,
  closedAt: null,
  archivedAt: null,
};
const eventClass = {
  id: '30000000-0000-4000-8000-000000000001',
  organizationId: org.id,
  eventId,
  name: 'Motorrad',
  code: 'MOTO',
  vehicleType: 'motorcycle' as const,
  sortOrder: 0,
  maxParticipants: null,
  closed: false,
  passengerMode: 'optional' as const,
};
const validTerms = [
  {
    key: 'participation',
    version: '1',
    language: 'de' as const,
    text: 'Teilnahmebedingungen',
    hash: 'a'.repeat(64),
  },
  {
    key: 'participation',
    version: '1',
    language: 'en' as const,
    text: 'Participation terms',
    hash: 'b'.repeat(64),
  },
];

function readinessApp(
  input: {
    status?: import('@nennbox/core').EventStatus;
    deadline?: string | null;
    concurrent?: boolean;
    classes?: (typeof eventClass)[];
    prices?: Array<{
      classId: string;
      baseCents: number;
      additionalEntryAdjustmentCents: number;
      earlyBirdDeadline: null;
      earlyBirdDiscountCents: number;
    }>;
    terms?: typeof validTerms | null;
    methods?: { transfer: boolean; online: boolean; onsite: boolean };
  } = {},
) {
  let transitions = 0;
  const deps = testDeps({
    config: { deploymentMode: 'community', organizationId: org.id },
    organizations: {
      getById: async () => org,
      update: async (_ctx, patch) => ({ ...org, ...patch }),
    },
    events: {
      listByOrganization: async () => [event],
      getById: async () => ({
        ...event,
        endsOn: input.status === 'closed' ? '2020-06-02' : event.endsOn,
        status: input.status ?? event.status,
        registrationClosesAt: input.deadline ?? null,
      }),
      transition: async (_ctx, _id, _from, status) => {
        transitions += 1;
        if (input.concurrent) return null;
        return { ...event, status };
      },
    },
    classes: {
      listByEvent: async () => input.classes ?? [eventClass],
      create: async () => eventClass,
      update: async () => eventClass,
    },
    pricing: {
      listByEvent: async () =>
        input.prices ?? [
          {
            classId: eventClass.id,
            baseCents: 2550,
            additionalEntryAdjustmentCents: 0,
            earlyBirdDeadline: null,
            earlyBirdDiscountCents: 0,
          },
        ],
      upsert: async (_ctx, _eventId, rule) => rule,
    },
    eventConsents: {
      get: async () => (input.terms === undefined ? validTerms : input.terms),
      update: async () => validTerms,
    },
    paymentsArea: {
      activeMethods: async () =>
        input.methods ?? { transfer: true, online: false, onsite: false },
    },
    authenticator: {
      authenticate: async () => ({ issuer: 'test', subject: 'admin' }),
    },
    memberships: {
      resolvePermissions: async () =>
        new Set(['event:write', 'event:read', 'class:write']),
    },
  });
  return { app: createApp(deps), transitions: () => transitions };
}

async function open(app: ReturnType<typeof readinessApp>['app']) {
  return app.request(`/admin/events/${eventId}/transitions`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ status: 'open' }),
  });
}

describe('opening an event', () => {
  it('rejects a missing offered language without falling back to German', async () => {
    const { app, transitions } = readinessApp({
      terms: validTerms.slice(0, 1),
    });
    const response = await open(app);
    expect(response.status).toBe(409);
    expect((await response.json()).error).toContain(
      'jeder angebotenen Sprache',
    );
    expect(transitions()).toBe(0);
  });
  it.each([
    ['without any classes', { classes: [] }, 'mindestens eine offene Klasse'],
    [
      'when every class is locked',
      { classes: [{ ...eventClass, closed: true }] },
      'mindestens eine offene Klasse',
    ],
    ['without a price rule', { prices: [] }, 'Startgeld'],
    [
      'without published participation terms',
      { terms: [] },
      'Teilnahmebedingungen',
    ],
  ])(
    'rejects opening %s before transitioning',
    async (_caseName, setup, message) => {
      const { app, transitions } = readinessApp(setup);
      const response = await open(app);
      expect(response.status).toBe(409);
      expect(await response.json()).toMatchObject({
        error: expect.stringContaining(message),
      });
      expect(transitions()).toBe(0);
    },
  );

  it('rejects opening without any usable payment method (#285)', async () => {
    const { app, transitions } = readinessApp({
      methods: { transfer: false, online: false, onsite: false },
    });
    const response = await open(app);
    expect(response.status).toBe(409);
    expect(await response.json()).toMatchObject({
      error: expect.stringContaining('Zahlungsart'),
    });
    expect(transitions()).toBe(0);
  });

  it('opens with on-site payment as the only method (#285)', async () => {
    const { app, transitions } = readinessApp({
      methods: { transfer: false, online: false, onsite: true },
    });
    expect((await open(app)).status).toBe(200);
    expect(transitions()).toBe(1);
  });

  it('maps incomplete price rule merges to 422', async () => {
    const { app } = readinessApp({ prices: [] });
    const response = await app.request(
      `/admin/events/${eventId}/pricing/${eventClass.id}`,
      {
        method: 'PUT',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ baseCents: 2500 }),
      },
    );
    expect(response.status).toBe(422);
    expect(await response.json()).toEqual({ error: 'Invalid price rule' });
  });

  it('opens when a usable class, price and published participation terms exist', async () => {
    const { app, transitions } = readinessApp();
    const response = await open(app);
    expect(response.status).toBe(200);
    expect(transitions()).toBe(1);
  });
});

describe('lifecycle conflicts', () => {
  it.each(['open', 'archived', 'completed'] as const)(
    'rejects reopening %s with 409 before checking readiness',
    async (status) => {
      const { app, transitions } = readinessApp({ status, classes: [] });
      const response = await open(app);
      expect(response.status).toBe(409);
      // Archived events are rejected by the read-only guard before any lifecycle check.
      expect((await response.json()).error).toMatch(
        status === 'archived'
          ? /Archived event is read-only/
          : /Invalid event transition/,
      );
      expect(transitions()).toBe(0);
    },
  );
  it('rejects an elapsed deadline and a lost transition race with 409', async () => {
    expect(
      (
        await open(
          readinessApp({ status: 'closed', deadline: '2020-01-01T00:00:00Z' })
            .app,
        )
      ).status,
    ).toBe(409);
    expect((await open(readinessApp({ concurrent: true }).app)).status).toBe(
      409,
    );
  });
  it.each([
    ['draft', 'closed'],
    ['open', 'completed'],
    ['completed', 'closed'],
    ['closed', 'archived'],
    ['closed', 'closed'],
  ] as const)('rejects %s -> %s with 409', async (status, target) => {
    const { app } = readinessApp({ status });
    const response = await app.request(`/admin/events/${eventId}/transitions`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ status: target }),
    });
    expect(response.status).toBe(409);
  });
});

it.each([
  ['open', 'closed'],
  ['closed', 'open'],
  ['closed', 'completed'],
  ['completed', 'archived'],
] as const)(
  'supports %s -> %s after completion before archiving',
  async (status, target) => {
    const { app } = readinessApp({ status });
    const response = await app.request(`/admin/events/${eventId}/transitions`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ status: target }),
    });
    expect(response.status).toBe(200);
    expect((await response.json()).status).toBe(target);
  },
);

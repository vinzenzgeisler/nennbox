import { createHash } from 'node:crypto';
import { describe, expect, it, vi } from 'vitest';
import type { ParticipantMemoryRepository } from '@nennbox/core';
import { createApp } from './app.js';
import {
  createInMemoryRegistrationRateLimiter,
  type RegistrationRateLimiter,
} from './rate-limit.js';
import { testDeps, testRegistration } from './testing.js';

const org = '10000000-0000-4000-8000-000000000001';
const otherOrg = '20000000-0000-4000-8000-000000000002';
const token = 'b'.repeat(43);
const identity = { organizationId: org, email: 'fahrer@example.test' };
const routes = [
  {
    path: '/public/participant-memory?eventSlug=race',
    method: 'GET',
    body: undefined,
    spy: 'view',
  },
  {
    path: '/public/participant-memory/take',
    method: 'POST',
    body: { eventSlug: 'race' },
    spy: 'take',
  },
  {
    path: '/public/participant-memory/consent',
    method: 'POST',
    body: { wordingVersion: 'v1' },
    spy: 'grantConsent',
  },
  {
    path: '/public/participant-memory/consent/revoke',
    method: 'POST',
    body: undefined,
    spy: 'revokeConsent',
  },
] as const;

function fixture(limiter?: RegistrationRateLimiter, organization = org) {
  let now = 0;
  const memory = {
    session: vi.fn(async () => ({ ...identity, organizationId: organization })),
    view: vi.fn(async () => ({
      consent: { granted: false, grantedAt: null, wordingVersion: 'v1' },
      offer: null,
    })),
    take: vi.fn(async () => ({
      driver: {},
      vehicles: [],
      passenger: {},
      documents: [],
    })),
    grantConsent: vi.fn(async () => true),
    revokeConsent: vi.fn(async () => {}),
  };
  const rateLimiter =
    limiter ?? createInMemoryRegistrationRateLimiter({ now: () => now });
  const app = createApp(
    testDeps({
      config: { deploymentMode: 'community', organizationId: organization },
      organizations: { getById: async () => null, update: async () => null },
      events: { listByOrganization: async () => [], getById: async () => null },
      publicRegistration: testRegistration({}, rateLimiter),
      participantMemory: memory as unknown as ParticipantMemoryRepository,
    }),
  );
  const send = (
    route = routes[0] as (typeof routes)[number],
    options: {
      token?: string;
      address?: string;
      forwarded?: string;
      noPeer?: boolean;
    } = {},
  ) =>
    app.request(
      route.path,
      {
        method: route.method,
        headers: {
          'content-type': 'application/json',
          cookie: 'participant_memory_session=' + (options.token ?? token),
          ...(options.forwarded
            ? { 'x-forwarded-for': options.forwarded }
            : {}),
        },
        ...(route.body === undefined
          ? {}
          : { body: JSON.stringify(route.body) }),
      },
      options.noPeer
        ? {}
        : {
            incoming: {
              socket: { remoteAddress: options.address ?? '203.0.113.9' },
            },
          },
    );
  return {
    memory,
    send,
    advance: () => {
      now += 60_001;
    },
  };
}

describe('participant memory session/client budgets', () => {
  it.each(['', 'short'])(
    'bounds missing/malformed session cookies before repository access (%s)',
    async (cookie) => {
      const f = fixture();
      for (let i = 0; i < 60; i++)
        expect((await f.send(routes[0], { token: cookie })).status).toBe(404);
      expect((await f.send(routes[1], { token: cookie })).status).toBe(429);
      expect(f.memory.session).not.toHaveBeenCalled();
    },
  );

  it('keeps session and organization allowances separate on the same client', async () => {
    const limiter = createInMemoryRegistrationRateLimiter();
    const a = fixture(limiter);
    const b = fixture(limiter, otherOrg);
    for (let i = 0; i < 30; i++) expect((await a.send()).status).toBe(200);
    expect((await a.send()).status).toBe(429);
    expect((await a.send(routes[0], { token: 'c'.repeat(43) })).status).toBe(
      200,
    );
    expect((await b.send()).status).toBe(200);
  });

  it.each(routes)(
    'limits $spy before touching session or participant storage',
    async (route) => {
      const f = fixture();
      for (let i = 0; i < 30; i++)
        expect((await f.send(route)).status).toBe(200);
      const blocked = await f.send(route);
      expect(blocked.status).toBe(429);
      expect(await blocked.json()).toEqual({ error: 'Unavailable' });
      expect(blocked.headers.get('retry-after')).toBe('60');
      expect(blocked.headers.get('cache-control')).toBe('private, no-store');
      expect(f.memory.session).toHaveBeenCalledTimes(30);
      expect(f.memory[route.spy]).toHaveBeenCalledTimes(30);
      f.advance();
      expect((await f.send(route)).status).toBe(200);
    },
  );

  it('shares the session budget between all four routes, not one allowance per operation', async () => {
    const f = fixture();
    for (let i = 0; i < 30; i++)
      expect((await f.send(routes[i % routes.length]!)).status).toBe(200);
    for (const route of routes) expect((await f.send(route)).status).toBe(429);
    expect(f.memory.session).toHaveBeenCalledTimes(30);
  });

  it('bounds rotating sessions per client and does not trust spoofed forwarding headers', async () => {
    const f = fixture();
    for (let i = 0; i < 60; i++) {
      expect(
        (await f.send(routes[0], { token: String(i).padStart(43, 'c') }))
          .status,
      ).toBe(200);
    }
    expect(
      (
        await f.send(routes[1], {
          token: 'z'.repeat(43),
          forwarded: '198.51.100.55',
        })
      ).status,
    ).toBe(429);
    expect((await f.send(routes[1], { address: '203.0.113.10' })).status).toBe(
      200,
    );
  });

  it.each(routes)(
    'fails closed without trustworthy client identity for $spy',
    async (route) => {
      const f = fixture();
      expect((await f.send(route, { noPeer: true })).status).toBe(503);
      expect(f.memory.session).not.toHaveBeenCalled();
      expect(f.memory[route.spy]).not.toHaveBeenCalled();
    },
  );

  it.each(routes)(
    'fails closed when the limiter throws for $spy',
    async (route) => {
      const f = fixture({
        consume: async () => {
          throw new Error('offline');
        },
      });
      const response = await f.send(route);
      expect(response.status).toBe(503);
      expect(response.headers.get('cache-control')).toBe('private, no-store');
      expect(f.memory.session).not.toHaveBeenCalled();
    },
  );

  it('stores only a digest of the bearer in tenant-scoped rate-limit keys', async () => {
    const consume = vi.fn(async () => ({ allowed: true, retryAfterMs: 0 }));
    const f = fixture({ consume });
    expect((await f.send()).status).toBe(200);
    expect(consume).toHaveBeenCalledWith('203.0.113.9', [
      { key: 'participant-memory-session:' + org, limit: 60, windowMs: 60_000 },
      {
        key:
          'participant-memory-session:' +
          org +
          ':' +
          createHash('sha256').update(token).digest('hex'),
        limit: 30,
        windowMs: 60_000,
      },
    ]);
    expect(JSON.stringify(consume.mock.calls)).not.toContain(token);
  });

  it.each(routes)(
    'rejects a repository identity from another organization for $spy',
    async (route) => {
      const f = fixture();
      f.memory.session.mockResolvedValue({
        ...identity,
        organizationId: otherOrg,
      });
      const response = await f.send(route);
      expect(response.status).toBe(404);
      expect(await response.json()).toEqual({ error: 'Not available' });
      expect(f.memory[route.spy]).not.toHaveBeenCalled();
    },
  );

  it('gives the same neutral view for no offer, including an ambiguous shared address', async () => {
    const f = fixture();
    const response = await f.send();
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({
      consent: { granted: false },
      offer: null,
    });
    expect(JSON.stringify(await (await f.send()).json())).not.toMatch(
      /shared|known|email|address/i,
    );
  });
});

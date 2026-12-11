import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  configureParticipantAccessKey,
  participantAccessKey,
  type Database,
  type DriverPortalRepository,
} from '@nennbox/adapter-postgres';
import {
  createRequestContext,
  organizationId,
  permissionsForRole,
  type Logger,
} from '@nennbox/core';
import { createApp } from './app.js';
import { createProductApi } from './product.js';
import { createInMemoryRegistrationRateLimiter } from './rate-limit.js';
import { testDeps, testRegistration } from './testing.js';

// Review #306 N-P1-1: personal participant links and step-up codes need
// TEAM_INVITATION_TOKEN_KEY. The public assembly (`createProductApi`) must
// carry it, and a missing key must be visible in the server log.

const key = 'ab'.repeat(32);
const organization = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const remote = { incoming: { socket: { remoteAddress: '203.0.113.7' } } };
const logger = () =>
  ({ error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() }) as Logger &
    Record<'error' | 'warn' | 'info' | 'debug', ReturnType<typeof vi.fn>>;

const assemble = (extra: { invitationTokenKey?: string; log?: Logger }) => {
  const context = createRequestContext({
    deploymentMode: 'cloud',
    subject: { issuer: 'test', subject: 'office' },
    organizationId: organizationId(organization),
    permissions: permissionsForRole('office'),
    capabilities: new Set(),
    correlationId: 'wiring',
  });
  return createProductApi({
    db: { execute: vi.fn(async () => ({ rows: [] })) } as unknown as Database,
    edition: {
      deploymentMode: 'cloud',
      contexts: { public: async () => context, member: async () => context },
    },
    canonicalOrigin: async () => 'https://club.example.test',
    mail: { configuration: async () => ({}) as never },
    ...(extra.invitationTokenKey
      ? { invitationTokenKey: extra.invitationTokenKey }
      : {}),
    ...(extra.log ? { logger: extra.log } : {}),
  });
};

afterEach(() => configureParticipantAccessKey(undefined));

describe('participant access key in the product assembly', () => {
  it('takes the key from createProductApi options, not only from server.ts', () => {
    configureParticipantAccessKey(undefined);
    assemble({ invitationTokenKey: key, log: logger() });
    expect(participantAccessKey()).toBe(key);
  });

  it('logs an error at start when participant access is on but the key is missing', () => {
    configureParticipantAccessKey(undefined);
    const log = logger();
    assemble({ log });
    expect(log.error).toHaveBeenCalledWith(
      expect.stringContaining('TEAM_INVITATION_TOKEN_KEY'),
      expect.objectContaining({ where: 'start-up' }),
    );
  });

  it('stays quiet at start when the key is configured', () => {
    configureParticipantAccessKey(undefined);
    const log = logger();
    assemble({ invitationTokenKey: key, log });
    expect(log.error).not.toHaveBeenCalled();
  });
});

describe('uniform answers with a missing key still leave a server-side trace', () => {
  const fixture = (log: Logger) => {
    const driverPortal = {
      request: vi.fn(async () => undefined),
      requestStepUp: vi.fn(async () => undefined),
      resendLink: vi.fn(async () => undefined),
    } as unknown as DriverPortalRepository;
    const app = createApp(
      testDeps({
        config: { deploymentMode: 'community', organizationId: organization },
        logger: log,
        organizations: { getById: async () => null, update: async () => null },
        events: {
          listByOrganization: async () => [],
          getById: async () => null,
          getMutationEvent: async () => null,
        },
        driverPortal,
        objectStorage: {} as never,
        publicRegistration: testRegistration(
          {},
          createInMemoryRegistrationRateLimiter({ now: () => 0 }),
        ),
      }),
    );
    return { app, driverPortal };
  };
  const post = (
    app: ReturnType<typeof fixture>['app'],
    path: string,
    body: unknown,
    cookie = '',
  ) =>
    app.request(
      path,
      {
        method: 'POST',
        headers: { 'content-type': 'application/json', cookie },
        body: JSON.stringify(body),
      },
      remote,
    );

  it('keeps the answer identical and logs on every access request', async () => {
    configureParticipantAccessKey(undefined);
    const log = logger();
    const { app } = fixture(log);
    const answer = await post(app, '/public/driver-portal/request', {
      eventSlug: 'spring',
      email: 'ada@example.test',
    });
    expect(answer.status).toBe(200);
    expect(await answer.json()).toEqual({ accepted: true });
    await post(
      app,
      '/public/driver-portal/step-up/request',
      {},
      `driver_portal_session=${'a'.repeat(43)}`,
    );
    await post(app, '/public/driver-portal/mail-link/resend', {
      token: 'b'.repeat(43),
    });
    expect(log.error).toHaveBeenCalledTimes(3);
  });

  it('does not log when the key is configured', async () => {
    configureParticipantAccessKey(key);
    const log = logger();
    const { app } = fixture(log);
    await post(app, '/public/driver-portal/request', {
      eventSlug: 'spring',
      email: 'ada@example.test',
    });
    expect(log.error).not.toHaveBeenCalled();
  });
});

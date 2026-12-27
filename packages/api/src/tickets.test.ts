import { describe, expect, it, vi } from 'vitest';
import {
  createRequestContext,
  organizationId,
  permissionsForRole,
  type MembershipRole,
  type TicketRepository,
} from '@nennbox/core';
import type { DriverPortalRepository } from '@nennbox/adapter-postgres';
import { createApp } from './app.js';
import { testDeps, testRegistration } from './testing.js';

const org = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const eventId = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const groupId = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const ticketId = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
const token = 'x'.repeat(43);
const context = (role?: MembershipRole) =>
  createRequestContext({
    organizationId: organizationId(org),
    deploymentMode: 'cloud',
    permissions: role ? permissionsForRole(role) : new Set(),
    capabilities: new Set(),
    correlationId: 'ticket-test',
  });
function fixture(
  options: {
    role?: MembershipRole;
    session?: boolean;
    rateLimited?: boolean;
  } = {},
) {
  const tickets = {
    list: vi.fn<TicketRepository['list']>(async () => []),
    get: vi.fn(async () => null),
    create: vi.fn(async () => ({ id: ticketId })),
    reply: vi.fn(async () => null),
    update: vi.fn(async () => null),
    unreadCount: vi.fn(async () => 4),
  };
  const portal = {
    session: vi.fn(async () =>
      options.session === false
        ? null
        : {
            eventId,
            groupId,
            participantEmail: 'verified@example.org',
            healthErasureOnly: false,
          },
    ),
    ownsEntry: vi.fn(async () => null),
  };
  const app = createApp(
    testDeps({
      config: { deploymentMode: 'cloud' },
      organizations: { getById: async () => null, update: async () => null },
      events: { getById: async () => null, listByOrganization: async () => [] },
      contextResolvers: {
        member: async () => (options.role ? context(options.role) : null),
        public: async () => context(),
      },
      tickets: tickets as unknown as TicketRepository,
      driverPortal: portal as unknown as DriverPortalRepository,
      publicRegistration: testRegistration(
        {},
        {
          persistence: 'shared',
          consume: async () => ({
            allowed: !options.rateLimited,
            retryAfterMs: 2000,
          }),
        },
      ),
    }),
  );
  const request = (
    path: string,
    method = 'GET',
    body?: unknown,
    extra: Record<string, string> = {},
  ) =>
    app.request(
      `http://localhost${path}`,
      {
        method,
        headers: {
          cookie: `driver_portal_session=${token}`,
          'content-type': 'application/json',
          ...extra,
        },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      },
      { incoming: { socket: { remoteAddress: '127.0.0.1' } } },
    );
  return { request, tickets, portal };
}

describe('ticket API authorization', () => {
  it('requires membership for office routes', async () => {
    const f = fixture();
    expect((await f.request('/admin/tickets')).status).toBe(401);
    expect(f.tickets.list).not.toHaveBeenCalled();
  });
  it.each(['cashier', 'scrutineer', 'viewer'] as const)(
    'does not disclose correspondence to %s',
    async (role) => {
      const f = fixture({ role });
      expect((await f.request('/admin/tickets')).status).toBe(403);
      expect((await f.request('/admin/tickets/unread')).status).toBe(403);
      expect(
        (
          await f.request(`/admin/tickets/${ticketId}/messages`, 'POST', {
            body: 'reply',
          })
        ).status,
      ).toBe(403);
      expect(f.tickets.list).not.toHaveBeenCalled();
      expect(f.tickets.reply).not.toHaveBeenCalled();
    },
  );
  it.each(['admin', 'office'] as const)(
    'grants explicit ticket permissions to %s',
    async (role) => {
      const f = fixture({ role });
      expect((await f.request('/admin/tickets')).status).toBe(200);
      expect(await (await f.request('/admin/tickets/unread')).json()).toEqual({
        count: 4,
      });
      expect(f.tickets.list.mock.calls[0]?.[0]).toMatchObject({
        organizationId: org,
      });
    },
  );
  it('maps foreign scope references without disclosing database errors', async () => {
    const f = fixture({ role: 'office' });
    f.tickets.create.mockRejectedValueOnce(
      new Error('query failed', {
        cause: { code: '23503', detail: 'secret reference' },
      }),
    );
    const response = await f.request('/admin/tickets', 'POST', {
      eventId,
      subject: 'Help',
      body: 'Question',
      participantEmail: 'a@example.org',
    });
    expect(response.status).toBe(422);
    expect(await response.json()).toEqual({
      error: 'Invalid ticket reference',
    });
  });
  it('treats a foreign event as missing', async () => {
    const f = fixture({ role: 'office' });
    f.tickets.create.mockRejectedValueOnce(new Error('Event not found'));
    expect(
      (
        await f.request('/admin/tickets', 'POST', {
          eventId,
          subject: 'Help',
          body: 'Question',
          participantEmail: 'a@example.org',
        })
      ).status,
    ).toBe(404);
  });
  it('rejects office tenant spoofing', async () => {
    const f = fixture({ role: 'office' });
    expect(
      (await f.request('/admin/tickets?organizationId=other')).status,
    ).toBe(400);
    expect(
      (
        await f.request('/admin/tickets', 'POST', {
          eventId,
          subject: 'Help',
          body: 'Question',
          participantEmail: 'a@example.org',
          organizationId: 'other',
        })
      ).status,
    ).toBe(400);
    expect(f.tickets.create).not.toHaveBeenCalled();
  });
});

describe('portal ticket scope', () => {
  it('binds list scope to the verified session, ignoring spoofed query selectors', async () => {
    const f = fixture();
    const response = await f.request(
      '/public/driver-portal/tickets?eventId=other&registrationGroupId=other',
    );
    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toContain('no-store');
    expect(f.tickets.list).toHaveBeenCalledWith(
      expect.objectContaining({ organizationId: org }),
      { eventId, registrationGroupId: groupId },
    );
  });
  it('binds participant email, event, group and author on create', async () => {
    const f = fixture();
    expect(
      (
        await f.request('/public/driver-portal/tickets', 'POST', {
          subject: 'Help',
          body: 'Question',
        })
      ).status,
    ).toBe(201);
    expect(f.tickets.create).toHaveBeenCalledWith(
      expect.objectContaining({ organizationId: org }),
      {
        eventId,
        registrationGroupId: groupId,
        participantEmail: 'verified@example.org',
        author: 'participant',
        subject: 'Help',
        body: 'Question',
      },
    );
  });
  it.each([
    'eventId',
    'registrationGroupId',
    'participantEmail',
    'author',
    'internal',
  ])('rejects participant-controlled %s', async (field) => {
    const f = fixture();
    expect(
      (
        await f.request('/public/driver-portal/tickets', 'POST', {
          subject: 'Help',
          body: 'Question',
          [field]: 'spoof',
        })
      ).status,
    ).toBe(400);
    expect(f.tickets.create).not.toHaveBeenCalled();
  });
  it('rejects a foreign entry before creating', async () => {
    const f = fixture();
    expect(
      (
        await f.request('/public/driver-portal/tickets', 'POST', {
          subject: 'Help',
          body: 'Question',
          entryId: ticketId,
        })
      ).status,
    ).toBe(404);
    expect(f.tickets.create).not.toHaveBeenCalled();
  });
  it('requires ordinary session access; does not fall back to erasure access', async () => {
    const f = fixture({ session: false });
    expect((await f.request('/public/driver-portal/tickets')).status).toBe(404);
    expect(f.tickets.list).not.toHaveBeenCalled();
  });
  it('scopes detail and replies and requests only public messages', async () => {
    const f = fixture();
    expect(
      (await f.request(`/public/driver-portal/tickets/${ticketId}`)).status,
    ).toBe(404);
    expect(f.tickets.get).toHaveBeenCalledWith(expect.anything(), ticketId, {
      registrationGroupId: groupId,
      publicOnly: true,
    });
    expect(
      (
        await f.request(
          `/public/driver-portal/tickets/${ticketId}/messages`,
          'POST',
          { body: 'Reply' },
        )
      ).status,
    ).toBe(404);
    expect(f.tickets.reply).toHaveBeenCalledWith(expect.anything(), ticketId, {
      body: 'Reply',
      author: 'participant',
      internal: false,
      registrationGroupId: groupId,
    });
  });
  it('blocks cross-origin writes before accessing the session', async () => {
    const f = fixture();
    expect(
      (
        await f.request(
          '/public/driver-portal/tickets',
          'POST',
          { subject: 'Help', body: 'Question' },
          { origin: 'https://evil.example' },
        )
      ).status,
    ).toBe(404);
    expect(f.portal.session).not.toHaveBeenCalled();
    expect(f.tickets.create).not.toHaveBeenCalled();
  });
  it.each(['GET', 'POST'])(
    'rate-limits %s before repository access',
    async (method) => {
      const f = fixture({ rateLimited: true });
      const response = await f.request(
        '/public/driver-portal/tickets',
        method,
        method === 'POST' ? { subject: 'Help', body: 'Question' } : undefined,
      );
      expect(response.status).toBe(429);
      expect(response.headers.get('retry-after')).toBe('2');
      expect(f.portal.session).not.toHaveBeenCalled();
    },
  );
});

it('passes validated queue filters to the existing repository', async () => {
  const f = fixture({ role: 'office' });
  const response = await f.request(
    '/admin/tickets?search=Lizenz&assignee=me&olderThanDays=3&sort=oldest',
  );
  expect(response.status).toBe(200);
  expect(f.tickets.list).toHaveBeenCalledWith(expect.anything(), {
    search: 'Lizenz',
    assignee: 'me',
    olderThanDays: 3,
    sort: 'oldest',
  });
});
it.each([
  'assignee=foreign',
  'olderThanDays=-1',
  'olderThanDays=366',
  'sort=unsupported',
  'organizationId=spoof',
])(
  'rejects invalid queue filter %s before repository access',
  async (query) => {
    const f = fixture({ role: 'office' });
    expect((await f.request('/admin/tickets?' + query)).status).toBe(400);
    expect(f.tickets.list).not.toHaveBeenCalled();
  },
);

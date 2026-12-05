import { describe, expect, it, vi } from 'vitest';
import {
  createRequestContext,
  organizationId,
  permissionsForRole,
  type MembershipRole,
  type TicketMailboxRepository,
} from '@nennbox/core';
import { createApp } from './app.js';
import { testDeps } from './testing.js';

const org = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const ticket = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
function fixture(role?: MembershipRole) {
  const mailbox = {
    parked: vi.fn(async () => []),
    assignees: vi.fn(async () => []),
    discard: vi.fn<TicketMailboxRepository['discard']>(async () => true),
    assign: vi.fn<TicketMailboxRepository['assign']>(async () => true),
  } satisfies TicketMailboxRepository;
  const context = createRequestContext({
    organizationId: organizationId(org),
    deploymentMode: 'cloud',
    permissions: role ? permissionsForRole(role) : new Set(),
    capabilities: new Set(),
    correlationId: 'mailbox-test',
  });
  const app = createApp(
    testDeps({
      config: { deploymentMode: 'cloud' },
      organizations: { getById: async () => null, update: async () => null },
      events: { getById: async () => null, listByOrganization: async () => [] },
      contextResolvers: {
        member: async () => (role ? context : null),
        public: async () => context,
      },
      ticketMailbox: mailbox,
    }),
  );
  const post = (path: string, body: unknown) =>
    app.request(
      'http://localhost/admin/ticket-mailbox/parked/' + path,
      {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
      },
      { incoming: { socket: { remoteAddress: '127.0.0.1' } } },
    );
  return { mailbox, post };
}

describe('ticket mailbox routes', () => {
  it('lets office staff discard and assign, validating strictly', async () => {
    const f = fixture('office');
    expect((await f.post('discard', { messageId: '<a@b.test>' })).status).toBe(
      200,
    );
    expect(f.mailbox.discard.mock.calls[0]![1]).toBe('<a@b.test>');
    expect(
      (await f.post('assign', { messageId: '<a@b.test>', ticketId: ticket }))
        .status,
    ).toBe(200);
    expect(f.mailbox.assign.mock.calls[0]!.slice(1)).toEqual([
      '<a@b.test>',
      ticket,
    ]);
    expect(
      (await f.post('assign', { messageId: '<a@b.test>', ticketId: 'x' }))
        .status,
    ).toBe(400);
    expect(
      (await f.post('discard', { messageId: '<a@b.test>', extra: 1 })).status,
    ).toBe(400);
    f.mailbox.discard.mockResolvedValueOnce(false);
    expect((await f.post('discard', { messageId: '<a@b.test>' })).status).toBe(
      404,
    );
  });
  it.each([undefined, 'viewer', 'cashier'] as const)(
    'refuses %s',
    async (role) => {
      const f = fixture(role);
      expect(
        (await f.post('discard', { messageId: '<a@b.test>' })).status,
      ).toBeGreaterThanOrEqual(401);
      expect(f.mailbox.discard).not.toHaveBeenCalled();
    },
  );
});

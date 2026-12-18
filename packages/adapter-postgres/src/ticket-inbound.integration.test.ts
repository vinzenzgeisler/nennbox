import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { runMigrations } from 'graphile-worker';
import { createDatabase, migrate } from './database-service.js';
import { createPostgresTicketRepository } from './tickets.js';
import { createTicketInboundRepository } from './ticket-inbound.js';
import { enqueueTicketReplyMail } from './ticket-outbound.js';
import {
  memoryFixture,
  adminContext as baseAdminContext,
  publicContext,
} from './participants/memory/participant-memory-fixture.js';
const adminContext = (org: string) => ({
  ...baseAdminContext(org),
  permissions: new Set([
    'entry:read',
    'entry:write',
    'ticket:read',
    'ticket:write',
  ]),
});
const url = process.env.NENNBOX_TEST_DATABASE_URL;
describe.skipIf(!url)('inbound ticket mail persistence', () => {
  let handle: Awaited<ReturnType<typeof createDatabase>>;
  const orgs: string[] = [];
  beforeAll(async () => {
    await migrate(url!);
    await runMigrations({ connectionString: url! });
    handle = await createDatabase(url!);
  }, 60000);
  afterAll(async () => {
    if (!handle) return;
    await handle.db.transaction(async (tx) => {
      await tx.execute(
        sql`select set_config('app.event_maintenance','on',true)`,
      );
      for (const id of orgs) {
        await tx.execute(
          sql`delete from email_outbox where organization_id=${id}::uuid`,
        );
        await tx.execute(
          sql`delete from event where organization_id=${id}::uuid`,
        );
        await tx.execute(sql`delete from organization where id=${id}::uuid`);
      }
    });
    await handle.pool.end();
  });
  it('publishes once, fences old claims, parks spoofed senders and isolates tenants', async () => {
    const fixture = memoryFixture(handle.db, orgs);
    const tenant = await fixture.tenant('inbound');
    const foreign = await fixture.tenant('inbound-other');
    const registration = await fixture.registration(tenant, {
      email: 'participant@example.test',
    });
    const org = tenant.org.id;
    const repo = createPostgresTicketRepository(handle.db);
    const ticket = await repo.create(publicContext(org), {
      eventId: tenant.past.event.id,
      registrationGroupId: registration.group.id,
      subject: 'Help',
      body: 'Question',
      participantEmail: 'participant@example.test',
      author: 'participant',
    });
    const store = createTicketInboundRepository(handle.db);
    const mail = {
      messageId: '<reply@example.test>',
      sender: 'participant@example.test',
      senderAuthenticated: true,
      recipients: [],
      subject: 'Help',
      text: 'Answer',
    };
    const token = (await store.claim(org, mail.messageId))!;
    expect(await store.claim(org, mail.messageId)).toBeNull();
    expect(
      await store.finish({
        organizationId: org,
        messageId: mail.messageId,
        token: '00000000-0000-0000-0000-000000000000',
        ticketId: ticket.id,
        mail,
      }),
    ).toBe('stale');
    expect(
      await store.finish({
        organizationId: org,
        messageId: mail.messageId,
        token,
        ticketId: ticket.id,
        mail,
      }),
    ).toBe('published');
    expect(await store.claim(org, mail.messageId)).toBeNull();
    expect(
      (await repo.get(adminContext(org), ticket.id))!.messages,
    ).toHaveLength(2);
    for (const [messageId, sender, authenticated, reason] of [
      ['<spoof@test.test>', 'attacker@example.test', true, 'sender-mismatch'],
      [
        '<forged@test.test>',
        'participant@example.test',
        false,
        'sender-unverified',
      ],
    ] as const) {
      const token = (await store.claim(org, messageId))!;
      expect(
        await store.finish({
          organizationId: org,
          messageId,
          token,
          ticketId: ticket.id,
          mail: {
            ...mail,
            messageId,
            sender,
            senderAuthenticated: authenticated,
          },
        }),
      ).toBe('parked');
      const result = await handle.db.execute(
        sql`select reason from ticket_inbound_mail where organization_id=${org} and message_id=${messageId}`,
      );
      expect(result.rows[0]!.reason).toBe(reason);
    }
    const foreignToken = (await store.claim(foreign.org.id, mail.messageId))!;
    expect(
      await store.finish({
        organizationId: foreign.org.id,
        messageId: mail.messageId,
        token: foreignToken,
        ticketId: ticket.id,
        mail,
      }),
    ).toBe('parked');
    expect(
      (await repo.get(adminContext(org), ticket.id))!.messages,
    ).toHaveLength(2);
    const reclaimedId = '<reclaimed@test.test>';
    const old = (await store.claim(org, reclaimedId))!;
    await handle.db.execute(
      sql`update ticket_inbound_mail set lease_until=now()-interval '1 minute' where organization_id=${org} and message_id=${reclaimedId}`,
    );
    const fresh = (await store.claim(org, reclaimedId))!;
    expect(fresh).not.toBe(old);
    expect(
      await store.finish({
        organizationId: org,
        messageId: reclaimedId,
        token: old,
        ticketId: ticket.id,
        mail,
      }),
    ).toBe('stale');
    expect(
      await store.finish({
        organizationId: org,
        messageId: reclaimedId,
        token: fresh,
        ticketId: ticket.id,
        mail,
      }),
    ).toBe('published');
  });
  it('queues public office mail once but never queues internal notes', async () => {
    const fixture = memoryFixture(handle.db, orgs);
    const tenant = await fixture.tenant('outbound');
    const org = tenant.org.id;
    const repo = createPostgresTicketRepository(handle.db);
    const ctx = adminContext(org);
    const ticket = await repo.create(ctx, {
      eventId: tenant.past.event.id,
      subject: 'Help',
      body: 'Hello',
      participantEmail: 'participant@example.test',
      author: 'office',
    });
    const first = await enqueueTicketReplyMail(
      handle.db,
      org,
      ticket.id,
      ticket.messages[0]!.id,
    );
    expect(first).toBeTruthy();
    expect(
      await enqueueTicketReplyMail(
        handle.db,
        org,
        ticket.id,
        ticket.messages[0]!.id,
      ),
    ).toBe(first);
    const reply = await repo.reply(ctx, ticket.id, {
      author: 'office',
      internal: true,
      body: 'Secret',
    });
    expect(
      await enqueueTicketReplyMail(
        handle.db,
        org,
        ticket.id,
        reply!.messages.at(-1)!.id,
      ),
    ).toBeNull();
  });
});

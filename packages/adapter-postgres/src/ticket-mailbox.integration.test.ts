import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createDatabase, migrate } from './database-service.js';
import { createPostgresTicketRepository } from './tickets.js';
import { createTicketInboundRepository } from './ticket-inbound.js';
import { createTicketMailboxRepository } from './ticket-mailbox.js';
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
describe.skipIf(!url)('unattributed and failed inbound mail', () => {
  let handle: Awaited<ReturnType<typeof createDatabase>>;
  const orgs: string[] = [];
  beforeAll(async () => {
    await migrate(url!);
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
  const mail = (messageId: string, extra: object = {}) => ({
    messageId,
    sender: 'participant@example.test',
    senderAuthenticated: false,
    recipients: [],
    subject: 'Frage',
    text: 'Antwort unten\n> Zitat\nMeine Antwort',
    ...extra,
  });

  it('keeps sanitized content of every parked mail visible, lets staff assign or discard, and purges after 30 days', async () => {
    const fixture = memoryFixture(handle.db, orgs);
    const tenant = await fixture.tenant('mailbox');
    const foreign = await fixture.tenant('mailbox-other');
    const registration = await fixture.registration(tenant, {
      email: 'participant@example.test',
    });
    const org = tenant.org.id;
    const ctx = adminContext(org);
    const ticket = await createPostgresTicketRepository(handle.db).create(
      publicContext(org),
      {
        eventId: tenant.past.event.id,
        registrationGroupId: registration.group.id,
        subject: 'Hilfe',
        body: 'Frage',
        participantEmail: 'participant@example.test',
        author: 'participant',
      },
    );
    const store = createTicketInboundRepository(handle.db);
    const mailbox = createTicketMailboxRepository(handle.db);

    // Unverified sender on a valid ticket route, unroutable mail and an unknown route:
    // each is parked WITH content, not silently dropped.
    const cases: [string, string | null, string][] = [
      ['<unverified@t.test>', ticket.id, 'sender-unverified'],
      ['<unroutable@t.test>', null, 'unroutable'],
    ];
    for (const [id, ticketId, reason] of cases) {
      const token = (await store.claim(org, id))!;
      expect(
        await store.finish({
          organizationId: org,
          messageId: id,
          token,
          ticketId,
          mail: mail(id),
        }),
      ).toBe('parked');
      expect(
        (
          await handle.db.execute(
            sql`select reason from ticket_inbound_mail where organization_id=${org}::uuid and message_id=${id}`,
          )
        ).rows[0]!.reason,
      ).toBe(reason);
    }
    // Poisoned values never reach Postgres even if a caller forgot to normalise.
    const poisonId = '<poison@t.test>';
    const poisonToken = (await store.claim(org, poisonId))!;
    await store.finish({
      organizationId: org,
      messageId: poisonId,
      token: poisonToken,
      ticketId: null,
      mail: mail(poisonId, { subject: 'Sub\0ject\r\nX', text: 'a\0b' }),
    });
    // Refused mail: failed receipt with a code and minimal sanitized info.
    const failedId = '<failed@t.test>';
    await store.fail({
      organizationId: org,
      messageId: failedId,
      reason: 'processing-error',
      info: { sender: 'participant@example.test', subject: 'Kaputt\0\r\nX' },
    });
    await store.fail({
      organizationId: org,
      messageId: '<published@t.test>',
      reason: 'processing-error',
    });
    // A failure never overwrites a settled outcome.
    await store.fail({
      organizationId: org,
      messageId: '<unverified@t.test>',
      reason: 'processing-error',
    });

    const listed = await mailbox.parked(ctx);
    expect(
      listed.map((item) => [item.messageId, item.status, item.reason]).sort(),
    ).toEqual(
      [
        ['<unverified@t.test>', 'parked', 'sender-unverified'],
        ['<unroutable@t.test>', 'parked', 'unroutable'],
        ['<poison@t.test>', 'parked', 'unroutable'],
        ['<failed@t.test>', 'failed', 'processing-error'],
        ['<published@t.test>', 'failed', 'processing-error'],
      ].sort(),
    );
    const unverified = listed.find(
      (i) => i.messageId === '<unverified@t.test>',
    );
    expect(unverified).toMatchObject({
      sender: 'participant@example.test',
      subject: 'Frage',
      body: 'Antwort unten\n> Zitat\nMeine Antwort',
    });
    expect(listed.find((i) => i.messageId === poisonId)).toMatchObject({
      subject: 'Subject X',
      body: 'ab',
    });
    expect(listed.find((i) => i.messageId === failedId)).toMatchObject({
      subject: 'Kaputt X',
      body: null,
    });
    // Tenant isolation and permission.
    expect(await mailbox.parked(adminContext(foreign.org.id))).toEqual([]);
    expect(await mailbox.discard(adminContext(foreign.org.id), failedId)).toBe(
      false,
    );
    await expect(
      mailbox.discard(
        { ...ctx, permissions: new Set(['ticket:read']) },
        failedId,
      ),
    ).rejects.toThrow('Forbidden');

    // Assign as internal note: invisible to the participant, receipt content cleared.
    expect(
      await mailbox.assign(
        ctx,
        '<unverified@t.test>',
        '99999999-9999-4999-8999-999999999999',
      ),
    ).toBe(false);
    expect(await mailbox.parked(ctx)).toHaveLength(5);
    expect(await mailbox.assign(ctx, '<unverified@t.test>', ticket.id)).toBe(
      true,
    );
    const detail = (await createPostgresTicketRepository(handle.db).get(
      ctx,
      ticket.id,
    ))!;
    const note = detail.messages.at(-1)!;
    expect(note).toMatchObject({ internal: true, author: 'office' });
    expect(note.body).toContain('participant@example.test');
    expect(note.body).toContain('Meine Antwort');
    expect(
      (await createPostgresTicketRepository(handle.db).get(
        publicContext(org),
        ticket.id,
        { registrationGroupId: registration.group.id },
      ))!.messages.some((m) => m.internal),
    ).toBe(false);
    expect(await mailbox.assign(ctx, '<unverified@t.test>', ticket.id)).toBe(
      false,
    );
    expect(await mailbox.discard(ctx, failedId)).toBe(true);
    expect(await mailbox.discard(ctx, failedId)).toBe(false);
    // A discarded receipt still dedupes.
    expect(await store.claim(org, failedId)).toBeNull();
    expect(await store.settled(org, failedId)).toBe(true);

    // Retention: receipts of every status disappear after 30 days.
    await handle.db.execute(
      sql`update ticket_inbound_mail set created_at=now()-interval '31 days' where organization_id=${org}::uuid and message_id in ('<unroutable@t.test>','<unverified@t.test>')`,
    );
    await store.cleanup(org);
    const left = await handle.db.execute(
      sql`select message_id from ticket_inbound_mail where organization_id=${org}::uuid`,
    );
    expect(left.rows.map((r) => r.message_id).sort()).toEqual(
      ['<poison@t.test>', '<failed@t.test>', '<published@t.test>'].sort(),
    );
  });
});

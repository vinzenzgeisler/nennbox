import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, it, expect } from 'vitest';
import { createDatabase, migrate } from './database-service.js';
import { memoryFixture } from './participants/memory/participant-memory-fixture.js';
import { createTicketInboundRepository } from './ticket-inbound.js';
import { createTicketMailboxRepository } from './ticket-mailbox.js';
import { createRequestContext, organizationId } from '@nennbox/core';
const url = process.env.NENNBOX_TEST_DATABASE_URL;
describe.skipIf(!url)('original outbound mail reply ingestion', () => {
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
      for (const org of orgs) {
        await tx.execute(
          sql`delete from email_outbox where organization_id=${org}::uuid`,
        );
        await tx.execute(
          sql`delete from event where organization_id=${org}::uuid`,
        );
        await tx.execute(sql`delete from organization where id=${org}::uuid`);
      }
    });
    await handle.pool.end();
  });
  it('creates a scoped question once from a sent registration mail and parks foreign references', async () => {
    const fixture = memoryFixture(handle.db, orgs);
    const tenant = await fixture.tenant('source-mail');
    const foreign = await fixture.tenant('source-other');
    const registration = await fixture.registration(tenant, {
      email: 'participant@example.test',
    });
    const org = tenant.org.id;
    const source = await handle.db.execute<{
      id: string;
    }>(sql`insert into email_outbox(organization_id,event_id,registration_group_id,template_key,template_version,locale,recipient,idempotency_key,variables,status)
      values(${org}::uuid,${tenant.past.event.id}::uuid,${registration.group.id}::uuid,'entry-received',1,'de','participant@example.test','source-mail','{}','sent') returning id`);
    const store = createTicketInboundRepository(handle.db);
    const mail = {
      messageId: '<source-reply@example.test>',
      sender: 'participant@example.test',
      senderAuthenticated: true,
      recipients: [],
      subject: 'Anreise',
      text: 'Darf ich Freitag kommen?',
    };
    const token = (await store.claim(org, mail.messageId))!;
    expect(
      await store.finish({
        organizationId: org,
        messageId: mail.messageId,
        token,
        ticketId: null,
        sourceMailId: source.rows[0]!.id,
        mail,
      }),
    ).toBe('published');
    expect(await store.claim(org, mail.messageId)).toBeNull();
    const rows = await handle.db.execute(
      sql`select subject,registration_group_id from ticket where organization_id=${org}::uuid`,
    );
    expect(rows.rows).toHaveLength(1);
    expect(rows.rows[0]).toMatchObject({
      subject: 'Anreise',
      registration_group_id: registration.group.id,
    });
    const foreignToken = (await store.claim(foreign.org.id, mail.messageId))!;
    expect(
      await store.finish({
        organizationId: foreign.org.id,
        messageId: mail.messageId,
        token: foreignToken,
        ticketId: null,
        sourceMailId: source.rows[0]!.id,
        mail,
      }),
    ).toBe('parked');
    const ctx = createRequestContext({
      deploymentMode: 'cloud',
      organizationId: organizationId(org),
      permissions: new Set(['ticket:read']),
      capabilities: new Set(),
      correlationId: 'test',
    });
    expect(await createTicketMailboxRepository(handle.db).parked(ctx)).toEqual(
      [],
    );
    await expect(
      createTicketMailboxRepository(handle.db).parked({
        ...ctx,
        permissions: new Set(['entry:read']),
      }),
    ).rejects.toThrow('Forbidden');
  });
});

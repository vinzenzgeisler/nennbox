import { runMigrations } from 'graphile-worker';
import { and, eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createDatabase, migrate } from './database-service.js';
import { createPostgresTicketRepository } from './tickets.js';
import { createEventRetentionRepository } from './event-retention.js';
import {
  memoryFixture,
  adminContext,
  publicContext,
} from './participant-memory-fixture.js';
import {
  events,
  organizations,
  organizationMemberships,
  userIdentities,
} from './schema/organization.js';

const url = process.env.NENNBOX_TEST_DATABASE_URL;
describe.skipIf(!url)('tickets PostgreSQL integration', () => {
  let handle: Awaited<ReturnType<typeof createDatabase>>;
  const orgs: string[] = [];
  beforeAll(async () => {
    await migrate(url!);
    await runMigrations({ connectionString: url! });
    handle = await createDatabase(url!);
  }, 60_000);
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
        await tx.delete(events).where(eq(events.organizationId, org));
        await tx.delete(organizations).where(eq(organizations.id, org));
      }
    });
    await handle.pool.end();
  });
  const seed = async (label: string) => {
    const f = memoryFixture(handle.db, orgs);
    const tenant = await f.tenant(label);
    const registration = await f.registration(tenant, {
      email: 'participant@example.test',
    });
    return {
      tenant,
      registration,
      ctx: {
        ...adminContext(tenant.org.id),
        permissions: new Set([
          'entry:read',
          'entry:write',
          'ticket:read',
          'ticket:write',
        ]),
      },
      public: publicContext(tenant.org.id),
      repo: createPostgresTicketRepository(handle.db),
    };
  };
  it('scopes tenants/groups, hides internal notes/audit, tracks unread and reopens resolved tickets', async () => {
    const a = await seed('tickets-a');
    const b = await seed('tickets-b');
    const group = a.registration.group.id;
    const created = await a.repo.create(a.public, {
      eventId: a.tenant.past.event.id,
      registrationGroupId: group,
      entryId: a.registration.entry.id,
      subject: ' Help ',
      body: 'Question',
      participantEmail: 'participant@example.test',
      author: 'participant',
    });
    expect(created.subject).toBe('Help');
    expect(created.messages).toHaveLength(1);
    expect(created.audit).toEqual([]);
    expect(await a.repo.unreadCount(a.ctx)).toBe(1);
    expect(await a.repo.get(b.ctx, created.id)).toBeNull();
    expect(
      await a.repo.get(a.public, created.id, {
        registrationGroupId: b.registration.group.id,
      }),
    ).toBeNull();
    await expect(a.repo.list(a.public, {})).rejects.toThrow('Forbidden');
    await expect(
      a.repo.reply(a.public, created.id, {
        body: 'secret',
        author: 'participant',
        registrationGroupId: group,
        internal: true,
      }),
    ).rejects.toThrow('Forbidden');
    const read = await a.repo.get(a.ctx, created.id);
    expect(read!.audit).toHaveLength(1);
    expect(await a.repo.unreadCount(a.ctx)).toBe(0);
    await a.repo.reply(a.ctx, created.id, {
      body: 'Private',
      author: 'office',
      internal: true,
    });
    expect((await a.repo.get(a.ctx, created.id))!.status).toBe('open');
    await a.repo.reply(a.ctx, created.id, { body: 'Answer', author: 'office' });
    expect((await a.repo.get(a.ctx, created.id))!.status).toBe(
      'waiting_participant',
    );
    const list = await a.repo.list(a.public, { registrationGroupId: group });
    expect(list[0]!.unreadCount).toBe(1);
    const view = await a.repo.get(a.public, created.id, {
      registrationGroupId: group,
    });
    expect(view!.messages.map((m) => m.body)).toEqual(['Question', 'Answer']);
    expect(view!.audit).toEqual([]);
    expect(
      (await a.repo.list(a.public, { registrationGroupId: group }))[0]!
        .unreadCount,
    ).toBe(0);
    await a.repo.update(a.ctx, created.id, { status: 'resolved' });
    const reply = await a.repo.reply(a.public, created.id, {
      author: 'participant',
      body: 'One more thing',
      registrationGroupId: group,
    });
    expect(reply!.status).toBe('open');
    expect(await a.repo.unreadCount(a.ctx)).toBe(1);
    await expect(
      a.repo.create(a.ctx, {
        eventId: a.tenant.next.event.id,
        registrationGroupId: group,
        subject: 'Bad',
        body: 'Bad',
        participantEmail: 'a@b.test',
        author: 'office',
      }),
    ).rejects.toThrow();
    await expect(
      a.repo.create(a.ctx, {
        eventId: a.tenant.past.event.id,
        registrationGroupId: group,
        entryId: b.registration.entry.id,
        subject: 'Bad',
        body: 'Bad',
        participantEmail: 'a@b.test',
        author: 'office',
      }),
    ).rejects.toThrow();
  });
  it('supports office unlinked tickets and validates same-tenant active assignees', async () => {
    const a = await seed('tickets-assignee');
    const row = await a.repo.create(a.ctx, {
      eventId: a.tenant.past.event.id,
      subject: 'Office',
      body: 'Hello',
      participantEmail: 'a@b.test',
      author: 'office',
    });
    expect(row.registrationGroupId).toBeNull();
    const linked = await a.repo.create(a.ctx, {
      eventId: a.tenant.past.event.id,
      entryId: a.registration.entry.id,
      subject: 'Entry question',
      body: 'Hello',
      participantEmail: 'a@b.test',
      author: 'office',
    });
    expect(linked.registrationGroupId).toBe(a.registration.group.id);
    const [identity] = await handle.db
      .insert(userIdentities)
      .values({ issuer: 'ticket-test', subject: crypto.randomUUID() })
      .returning();
    try {
      await handle.db.insert(organizationMemberships).values({
        organizationId: a.ctx.organizationId,
        userIdentityId: identity!.id,
        role: 'admin',
      });
      expect(
        (await a.repo.update(a.ctx, row.id, {
          assigneeId: identity!.id,
          status: 'waiting_participant',
        }))!.assigneeId,
      ).toBe(identity!.id);
      await handle.db
        .update(organizationMemberships)
        .set({ status: 'disabled' })
        .where(
          and(
            eq(organizationMemberships.organizationId, a.ctx.organizationId),
            eq(organizationMemberships.userIdentityId, identity!.id),
          ),
        );
      await expect(
        a.repo.update(a.ctx, row.id, { assigneeId: identity!.id }),
      ).rejects.toThrow('Invalid assignee');
      expect(
        (await a.repo.update(a.ctx, row.id, { assigneeId: null }))!.assigneeId,
      ).toBeNull();
    } finally {
      await handle.db
        .delete(organizationMemberships)
        .where(eq(organizationMemberships.userIdentityId, identity!.id));
      await handle.db
        .delete(userIdentities)
        .where(eq(userIdentities.id, identity!.id));
    }
  });
  it('guards archive writes at repository and SQL boundaries while reads remain available; retention erases all ticket content', async () => {
    const a = await seed('tickets-retention');
    const row = await a.repo.create(a.ctx, {
      eventId: a.tenant.past.event.id,
      subject: 'PII',
      body: 'Personal content',
      participantEmail: 'a@b.test',
      author: 'office',
    });
    await handle.db
      .update(events)
      .set({ status: 'archived' })
      .where(eq(events.id, row.eventId));
    await expect(
      a.repo.reply(a.ctx, row.id, { body: 'No', author: 'office' }),
    ).rejects.toThrow('read-only');
    await expect(
      a.repo.update(a.ctx, row.id, { status: 'resolved' }),
    ).rejects.toThrow('read-only');
    await expect(
      handle.db.execute(sql`update ticket set subject='No' where id=${row.id}`),
    ).rejects.toThrow();
    expect(await a.repo.get(a.ctx, row.id)).not.toBeNull();
    const retention = createEventRetentionRepository(handle.db, {
      now: () => new Date('2027-07-01T12:00:00Z'),
    });
    await retention.erase(a.ctx, row.eventId);
    expect(await a.repo.get(a.ctx, row.id)).toBeNull();
    for (const table of ['ticket_message', 'ticket_audit', 'ticket_read']) {
      expect(
        (await handle.db.execute(sql`select id from ticket where id=${row.id}`))
          .rows,
      ).toHaveLength(0);
      expect(
        (
          await handle.db.execute(
            sql`select * from ${sql.identifier(table)} where ticket_id=${row.id}`,
          )
        ).rows,
      ).toHaveLength(0);
    }
    await handle.db.transaction(async (tx) => {
      await tx.execute(
        sql`select set_config('app.event_maintenance','on',true)`,
      );
      await tx
        .update(events)
        .set({ status: 'open' })
        .where(eq(events.id, row.eventId));
    });
    // The erasure marker also prevents creating new personal content after retention.
    await expect(
      a.repo.create(a.ctx, {
        eventId: row.eventId,
        subject: 'No',
        body: 'No',
        participantEmail: 'a@b.test',
        author: 'office',
      }),
    ).rejects.toThrow();
  });
  it('filters the queue before limiting and records automatic status changes', async () => {
    const a = await seed('tickets-queue');
    const b = await seed('tickets-queue-foreign');
    const create = (subject: string) =>
      a.repo.create(a.ctx, {
        eventId: a.tenant.past.event.id,
        subject,
        body: 'Question',
        participantEmail: 'queue@example.test',
        author: 'office',
      });
    const old = await create('Fahrerlizenz Original');
    const latest = await create('Startnummer ändern');
    await handle.db.execute(
      sql`update ticket set updated_at=now()-interval '10 days',created_at=now()-interval '11 days' where id=${old.id}`,
    );
    expect(
      (await a.repo.list(a.ctx, { search: 'LIZENZ' })).map((row) => row.id),
    ).toEqual([old.id]);
    expect(await a.repo.list(a.ctx, { search: '%' })).toEqual([]);
    expect(
      (await a.repo.list(a.ctx, { olderThanDays: 7 })).map((row) => row.id),
    ).toEqual([old.id]);
    expect(
      (await a.repo.list(a.ctx, { sort: 'oldest' })).map((row) => row.id),
    ).toEqual([old.id, latest.id]);
    expect(
      (await a.repo.list(a.ctx, { sort: 'created' })).map((row) => row.id),
    ).toEqual([latest.id, old.id]);
    expect(await a.repo.list(b.ctx, { search: 'Fahrerlizenz' })).toEqual([]);
    const [identity] = await handle.db
      .insert(userIdentities)
      .values({ issuer: 'queue-test', subject: crypto.randomUUID() })
      .returning();
    try {
      await handle.db.insert(organizationMemberships).values({
        organizationId: a.ctx.organizationId,
        userIdentityId: identity!.id,
        role: 'office',
      });
      await a.repo.update(a.ctx, old.id, { assigneeId: identity!.id });
      expect(
        (await a.repo.list(a.ctx, { assignee: 'unassigned' })).map(
          (row) => row.id,
        ),
      ).toEqual([latest.id]);
      expect(
        (await a.repo.list(a.ctx, { assignee: identity!.id })).map(
          (row) => row.id,
        ),
      ).toEqual([old.id]);
      const self = {
        ...a.ctx,
        subject: { issuer: identity!.issuer, subject: identity!.subject },
      };
      expect(
        (await a.repo.list(self, { assignee: 'me' })).map((row) => row.id),
      ).toEqual([old.id]);
      expect(await a.repo.list(a.ctx, { assignee: 'me' })).toEqual([]);
      const reply = await a.repo.reply(a.ctx, old.id, {
        author: 'office',
        body: 'Bitte Original mitbringen.',
      });
      expect(reply!.audit.at(-1)?.changes).toMatchObject({
        status: 'waiting_participant',
      });
    } finally {
      await a.repo.update(a.ctx, old.id, { assigneeId: null });
      await handle.db
        .delete(organizationMemberships)
        .where(eq(organizationMemberships.userIdentityId, identity!.id));
      await handle.db
        .delete(userIdentities)
        .where(eq(userIdentities.id, identity!.id));
    }
  });
});

import { randomUUID } from 'node:crypto';
import { sql, inArray } from 'drizzle-orm';
import { emailOutbox } from './mail-schema.js';
import { describe, expect, it } from 'vitest';
import { permissionsForRole, eventAccessKinds } from '@nennbox/core';
import { resolveAccessEvent } from './event-access.js';
import { createDatabase, migrate } from './database-service.js';
import { createEntryRepository } from './entry-repository.js';
import { createEventRepository } from './events.js';
import { createPostgresTicketRepository } from './tickets.js';
import { workbasketSeed } from './workbasket-test-fixture.js';
import { events, eventClasses } from './schema/organization.js';
import { entries, registrationGroups } from './schema/entries.js';
const url = process.env.NENNBOX_TEST_DATABASE_URL;
describe.skipIf(!url)('event-scoped staff collection projections', () => {
  it('filters entries, search totals, events and ticket unread counts by the event grant', async () => {
    await migrate(url!);
    const { db, pool } = await createDatabase(url!);
    const seed = workbasketSeed(db);
    const cleanupOrgs: string[] = [];
    try {
      const a = await seed('scope-list-a'),
        foreign = await seed('scope-list-b');
      cleanupOrgs.push(a.org.id, foreign.org.id);
      const [other] = await db
        .insert(events)
        .values({
          organizationId: a.org.id,
          slug: 'other',
          name: 'Other',
          startsOn: '2031-01-01',
          endsOn: '2031-01-01',
        })
        .returning();
      const [klass] = await db
        .insert(eventClasses)
        .values({
          organizationId: a.org.id,
          eventId: other!.id,
          name: 'Open',
          code: 'OPEN',
          vehicleType: 'car',
        })
        .returning();
      const [group] = await db
        .insert(registrationGroups)
        .values({
          organizationId: a.org.id,
          eventId: other!.id,
          personId: a.person.id,
        })
        .returning();
      const [otherEntry] = await db
        .insert(entries)
        .values({
          organizationId: a.org.id,
          eventId: other!.id,
          classId: klass!.id,
          registrationGroupId: group!.id,
          driverPersonId: a.person.id,
          vehicleId: a.vehicle.id,
          orgaCode: randomUUID(),
        })
        .returning();
      const whole = { ...a.ctx, permissions: permissionsForRole('admin') };
      const scoped = { ...whole, eventIds: [a.event.id] };
      const repo = createEntryRepository(db);
      const query = {
        page: 1,
        pageSize: 50,
        sort: 'createdAt' as const,
        direction: 'asc' as const,
      };
      expect((await repo.listAdmin(whole, query)).total).toBe(2);
      const list = await repo.listAdmin(scoped, query);
      expect(list.total).toBe(1);
      expect(list.items.map((row) => row.id)).toEqual([a.entry.id]);
      expect(
        (await repo.listAdmin(scoped, { ...query, search: 'Erika' })).total,
      ).toBe(1);
      expect(
        (await repo.listAdmin(scoped, { ...query, eventId: other!.id })).total,
      ).toBe(0);
      expect(await repo.getById(scoped, otherEntry!.id)).toBeNull();
      expect(
        (await createEventRepository(db).listByOrganization(scoped)).map(
          (event) => (event as { id: string }).id,
        ),
      ).toEqual([a.event.id]);
      expect(
        await createEventRepository(db).getById(scoped, other!.id),
      ).toBeNull();
      for (const [kind, id] of [
        ['entry', a.entry.id],
        ['class', a.klass.id],
        ['group', a.group.id],
      ] as const)
        expect(await resolveAccessEvent(db, whole, { kind, id })).toBe(
          a.event.id,
        );
      expect(
        await resolveAccessEvent(db, whole, {
          kind: 'entry',
          id: otherEntry!.id,
        }),
      ).toBe(other!.id);
      expect(
        await resolveAccessEvent(db, whole, {
          kind: 'entry',
          id: foreign.entry.id,
        }),
      ).toBeNull();
      for (const kind of eventAccessKinds)
        expect(
          await resolveAccessEvent(db, whole, { kind, id: randomUUID() }),
        ).toBeNull();
      const tickets = createPostgresTicketRepository(db);
      const inputs = [a.event.id, other!.id];
      for (const eventId of inputs) {
        const ticket = await tickets.create(whole, {
          eventId,
          subject: 'Scope ticket',
          body: 'Private event conversation',
          author: 'office',
          participantEmail: 'scope-ticket-' + randomUUID() + '@example.test',
        });
        await db.execute(
          sql`insert into ticket_message (organization_id,event_id,ticket_id,body,author) values (${a.org.id},${eventId},${ticket.id},'Unread participant message','participant')`,
        );
      }
      expect((await tickets.list(whole, {})).length).toBe(2);
      expect(
        (await tickets.list(scoped, {})).map((ticket) => ticket.eventId),
      ).toEqual([a.event.id]);
      expect(await tickets.unreadCount(whole)).toBe(2);
      expect(await tickets.unreadCount(scoped)).toBe(1);
      expect(await tickets.list({ ...scoped, eventIds: [] }, {})).toEqual([]);
      expect(await tickets.unreadCount({ ...scoped, eventIds: [] })).toBe(0);
      expect(
        (await repo.listAdmin({ ...scoped, eventIds: [] }, query)).total,
      ).toBe(0);
      expect(
        await createEventRepository(db).getById(scoped, foreign.event.id),
      ).toBeNull();
    } finally {
      if (cleanupOrgs.length)
        await db
          .delete(emailOutbox)
          .where(inArray(emailOutbox.organizationId, cleanupOrgs));
      await seed.cleanup();
      await pool.end();
    }
  });
});

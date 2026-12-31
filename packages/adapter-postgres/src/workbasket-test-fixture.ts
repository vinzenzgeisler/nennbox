import { inArray, sql } from 'drizzle-orm';
import { createRequestContext, organizationId } from '@nennbox/core';
import type { Database } from './database.js';
import { organizations, events, eventClasses } from './schema/organization.js';
import {
  people,
  registrationGroups,
  vehicles,
  entries,
} from './schema/entries.js';

export function workbasketSeed(db: Database) {
  const suffix = crypto.randomUUID();
  const created: string[] = [];
  const seed = async (label: string) => {
    // Migration tests also seed older schemas: use only the stable identity
    // columns, not today's ORM-wide insert/returning projection.
    const {
      rows: [org],
    } = await db.execute<{
      id: string;
      slug: string;
      name: string;
      timezone: string;
      locale: string;
    }>(sql`
      INSERT INTO organization (slug, name, timezone, locale)
      VALUES (${label + suffix}, ${label}, 'Europe/Berlin', 'de')
      RETURNING id, slug, name, timezone, locale
    `);
    created.push(org!.id);
    // Raw insert: columns added by later migrations do not exist in the older schemas seeded here.
    const {
      rows: [event],
    } = await db.execute<{
      id: string;
      organizationId: string;
      slug: string;
      name: string;
      startsOn: string;
      endsOn: string;
    }>(sql`
      INSERT INTO event (organization_id, slug, name, starts_on, ends_on)
      VALUES (${org!.id}, 'test', 'Test', '2030-06-01', '2030-06-01')
      RETURNING id, organization_id AS "organizationId", slug, name,
        starts_on::text AS "startsOn", ends_on::text AS "endsOn"
    `);
    // The pre-0066 schema has no event-class translations column either.
    const {
      rows: [klass],
    } = await db.execute<
      Pick<
        typeof eventClasses.$inferSelect,
        | 'id'
        | 'organizationId'
        | 'eventId'
        | 'name'
        | 'code'
        | 'vehicleType'
        | 'maxParticipants'
        | 'maxDisplacementCc'
      >
    >(sql`
      INSERT INTO event_class (organization_id, event_id, name, code, vehicle_type, max_participants, max_displacement_cc)
      VALUES (${org!.id}, ${event!.id}, 'Open', 'OPEN', 'car', 2, 2000)
      RETURNING id, organization_id AS "organizationId", event_id AS "eventId",
        name, code, vehicle_type AS "vehicleType", max_participants AS "maxParticipants",
        max_displacement_cc AS "maxDisplacementCc"
    `);
    const [person] = await db
      .insert(people)
      .values({
        organizationId: org!.id,
        firstName: 'Erika',
        lastName: 'Test',
        dateOfBirth: '2000-01-01',
      })
      .returning();
    const [group] = await db
      .insert(registrationGroups)
      .values({
        organizationId: org!.id,
        eventId: event!.id,
        personId: person!.id,
      })
      .returning();
    const [vehicle] = await db
      .insert(vehicles)
      .values({
        organizationId: org!.id,
        make: 'Test',
        model: 'Car',
        displacementCc: 2100,
      })
      .returning();
    const [entry] = await db
      .insert(entries)
      .values({
        organizationId: org!.id,
        eventId: event!.id,
        classId: klass!.id,
        registrationGroupId: group!.id,
        driverPersonId: person!.id,
        vehicleId: vehicle!.id,
        orgaCode: label + suffix,
      })
      .returning();
    const ctx = createRequestContext({
      deploymentMode: 'cloud',
      organizationId: organizationId(org!.id),
      permissions: new Set(),
      capabilities: new Set(),
      correlationId: suffix,
    });
    return {
      org: org!,
      event: event!,
      klass: klass!,
      person: person!,
      group: group!,
      vehicle: vehicle!,
      entry: entry!,
      ctx,
    };
  };
  return Object.assign(seed, {
    cleanup: async () => {
      if (created.length) {
        await db.delete(events).where(inArray(events.organizationId, created));
        await db
          .delete(organizations)
          .where(inArray(organizations.id, created));
      }
    },
  });
}

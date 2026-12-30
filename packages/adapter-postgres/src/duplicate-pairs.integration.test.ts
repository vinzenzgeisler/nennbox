import { createRequestContext, organizationId } from '@nennbox/core';
import { eq, sql } from 'drizzle-orm';
import { assertDuplicatePairSecurity } from './duplicate-pair-test-support.js';
import { describe, expect, it } from 'vitest';
import {
  createDatabase,
  createEntryRepository,
  createDuplicatePairRepository,
  dismissedDuplicatePairs,
  entries,
  eventClasses,
  events,
  organizations,
  people,
  registrationGroups,
  vehicles,
} from './index.js';

const url = process.env.NENNBOX_TEST_DATABASE_URL;

describe.skipIf(!url)(
  'dismissed duplicate pair persistence and isolation',
  () => {
    it('persists unordered decisions with exactly-once history, tenant/event boundaries, RLS and archive protection', async () => {
      const { db, pool } = await createDatabase(url!);
      const suffix = crypto.randomUUID();
      const orgIds: string[] = [];
      try {
        const seedTenant = async (label: string) => {
          const [org] = await db
            .insert(organizations)
            .values({
              slug: `related-starters-${label}-${suffix}`,
              name: 'Related starters',
              timezone: 'UTC',
              locale: 'de',
            })
            .returning();
          orgIds.push(org!.id);
          const [driver] = await db
            .insert(people)
            .values({
              organizationId: org!.id,
              firstName: 'Same',
              lastName: 'Driver',
            })
            .returning();
          const [vehicle] = await db
            .insert(vehicles)
            .values({ organizationId: org!.id, make: 'NSU', model: 'TT' })
            .returning();
          return { org: org!, driver: driver!, vehicle: vehicle! };
        };
        const a = await seedTenant('a');
        const b = await seedTenant('b');
        type Tenant = typeof a;
        const seedEvent = async (tenant: Tenant, slug: string) => {
          const [event] = await db
            .insert(events)
            .values({
              organizationId: tenant.org.id,
              slug,
              name: slug,
              startsOn: '2030-01-01',
              endsOn: '2030-01-01',
            })
            .returning();
          const [klass] = await db
            .insert(eventClasses)
            .values({
              organizationId: tenant.org.id,
              eventId: event!.id,
              name: 'Touring',
              code: 'TOUR',
              vehicleType: 'car',
            })
            .returning();
          return { event: event!, klass: klass! };
        };
        const first = await seedEvent(a, 'first');
        const second = await seedEvent(a, 'second');
        const foreign = await seedEvent(b, 'first');
        const [otherClass] = await db
          .insert(eventClasses)
          .values({
            organizationId: a.org.id,
            eventId: first.event.id,
            name: 'Other class',
            code: 'OTHER',
            vehicleType: 'car',
          })
          .returning();
        const seedEntry = async (
          tenant: Tenant,
          target: typeof first,
          requestedStartNumber: string,
          options: Partial<typeof entries.$inferInsert> = {},
        ) => {
          // Separate registration groups must not prevent matching the same driver.
          const [group] = await db
            .insert(registrationGroups)
            .values({
              organizationId: tenant.org.id,
              eventId: target.event.id,
              personId: tenant.driver.id,
            })
            .returning();
          const [entry] = await db
            .insert(entries)
            .values({
              organizationId: tenant.org.id,
              eventId: target.event.id,
              classId: target.klass.id,
              registrationGroupId: group!.id,
              driverPersonId: tenant.driver.id,
              vehicleId: tenant.vehicle.id,
              orgaCode: `TEST-${crypto.randomUUID()}`,
              requestedStartNumber,
              ...options,
            })
            .returning();
          return entry!;
        };
        const primary = await seedEntry(a, first, '11', {
          assignedStartNumber: '101',
        });
        const assigned = await seedEntry(a, first, '12', {
          assignedStartNumber: '102',
          classId: otherClass!.id,
        });
        const wishOnly = await seedEntry(a, first, '13', {
          classId: otherClass!.id,
        });
        await seedEntry(a, first, '14', {
          assignedStartNumber: '104',
          deletedAt: new Date(),
          deletionReason: 'Test deleted entry',
        });
        const otherEvent = await seedEntry(a, second, '21', {
          assignedStartNumber: '201',
        });
        const foreignPrimary = await seedEntry(b, foreign, '11', {
          assignedStartNumber: '101',
        });
        const foreignRelated = await seedEntry(b, foreign, '12', {
          assignedStartNumber: '102',
        });

        const ctx = (tenant: Tenant) =>
          createRequestContext({
            deploymentMode: 'cloud',
            organizationId: organizationId(tenant.org.id),
            permissions: new Set(['entry:read', 'entry:inspect']),
            capabilities: new Set(),
            correlationId: suffix,
          });
        const repo = createEntryRepository(db);
        const pairs = createDuplicatePairRepository(db);
        expect(
          await pairs.dismiss(
            ctx(a),
            first.event.id,
            primary.id,
            otherEvent.id,
            'tester',
          ),
        ).toBe(false);
        expect(
          await pairs.dismiss(
            ctx(b),
            first.event.id,
            primary.id,
            assigned.id,
            'tester',
          ),
        ).toBe(false);
        expect(
          await pairs.dismiss(
            ctx(a),
            first.event.id,
            primary.id,
            primary.id,
            'tester',
          ),
        ).toBe(false);
        expect(
          await pairs.dismiss(
            { ...ctx(a), permissions: new Set(['entry:read']) },
            first.event.id,
            primary.id,
            assigned.id,
            'tester',
          ),
        ).toBe(false);
        await db.execute(
          sql`DELETE FROM workbasket_invalidation WHERE organization_id=${a.org.id} AND event_id=${first.event.id}`,
        );
        expect(
          await Promise.all([
            pairs.dismiss(
              ctx(a),
              first.event.id,
              assigned.id,
              primary.id,
              'tester',
            ),
            pairs.dismiss(
              ctx(a),
              first.event.id,
              primary.id,
              assigned.id,
              'tester',
            ),
          ]),
        ).toEqual([true, true]);
        expect(
          await pairs.dismiss(
            ctx(a),
            first.event.id,
            primary.id,
            assigned.id,
            'tester',
          ),
        ).toBe(true);
        const stored = await db
          .select()
          .from(dismissedDuplicatePairs)
          .where(eq(dismissedDuplicatePairs.organizationId, a.org.id));
        expect(stored).toHaveLength(1);
        expect(stored[0]!.leftEntryId < stored[0]!.rightEntryId).toBe(true);
        expect(stored[0]!.actor).toBe('tester');
        await assertDuplicatePairSecurity(
          db,
          ctx(a),
          ctx(b),
          first.event.id,
          primary.id,
          assigned.id,
        );
        const detail = await repo.getById(ctx(a), primary.id);
        expect(
          detail!.statusProjection!.hints.find(
            (h) => h.key === 'double_starter',
          )!.relatedEntries,
        ).toEqual([{ entryId: wishOnly.id, startNumber: null }]);
        expect(
          detail!.adminHistory!.filter((item) =>
            item.detail.startsWith('Beide behalten'),
          ),
        ).toHaveLength(1);
        const reverse = await repo.getById(ctx(a), assigned.id);
        expect(
          reverse!.adminHistory!.filter((item) =>
            item.detail.startsWith('Beide behalten'),
          ),
        ).toHaveLength(1);
        expect(
          await pairs.dismiss(
            ctx(a),
            first.event.id,
            primary.id,
            wishOnly.id,
            'tester',
          ),
        ).toBe(true);
        const cleared = await repo.getById(ctx(a), primary.id);
        expect(
          cleared!.statusProjection!.hints.find(
            (h) => h.key === 'double_starter',
          )!.present,
        ).toBe(false);
        expect(
          (await repo.getById(
            ctx(b),
            foreignPrimary.id,
          ))!.statusProjection!.hints.find((h) => h.key === 'double_starter')!
            .relatedEntries,
        ).toEqual([{ entryId: foreignRelated.id, startNumber: '102' }]);
        expect(
          await pairs.messageCounts(ctx(a), first.event.id, [primary.id]),
        ).toEqual({});
      } finally {
        for (const id of orgIds) {
          await db.delete(events).where(eq(events.organizationId, id));
          await db.delete(organizations).where(eq(organizations.id, id));
        }
        await pool.end();
      }
    });
  },
);

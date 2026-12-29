import { runMigrations } from 'graphile-worker';
import { eq, sql } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { createRequestContext, organizationId } from '@nennbox/core';
import { createDatabase, migrate } from './database-service.js';
import { createOverviewRepository } from './event-overview.js';
import { organizations, events, eventClasses } from './schema/organization.js';
import {
  people,
  vehicles,
  registrationGroups,
  entries,
} from './schema/entries.js';
import { invoicePayments, invoices } from './schema/billing.js';
import { eventEntryDocumentTypes } from './schema/documents.js';

const url = process.env.NENNBOX_TEST_DATABASE_URL;
const snapshot = (totalCents: number) => ({
  version: '1' as const,
  currency: 'EUR',
  calculatedAt: '2030-01-01T00:00:00.000Z',
  totalCents,
  lines: [],
});

describe.skipIf(!url)('PostgreSQL event overview phase figures', () => {
  it('derives phase, trend, money, readiness, class waitlist/fees and wrap-up counts', async () => {
    await migrate(url!);
    await runMigrations({ connectionString: url! });
    const { db, pool } = await createDatabase(url!);
    const suffix = crypto.randomUUID();
    let org: string | undefined;
    try {
      const [organization] = await db
        .insert(organizations)
        .values({
          slug: `ovp-${suffix}`,
          name: 'Overview phase',
          timezone: 'Europe/Berlin',
          locale: 'de',
          currency: 'EUR',
        })
        .returning();
      org = organization!.id;
      const [event] = await db
        .insert(events)
        .values({
          organizationId: org,
          slug: `ovp-${suffix}`,
          name: 'Race',
          startsOn: '2030-06-10',
          endsOn: '2030-06-11',
          status: 'open',
          registrationClosesAt: new Date('2030-05-31T21:59:00.000Z'),
        })
        .returning();
      await db.insert(eventEntryDocumentTypes).values({
        organizationId: org,
        eventId: event!.id,
        key: 'license',
        name: 'License',
        required: true,
      });
      const [gt] = await db
        .insert(eventClasses)
        .values({
          organizationId: org,
          eventId: event!.id,
          name: 'GT',
          code: `GT-${suffix}`,
          vehicleType: 'car',
          maxParticipants: 2,
          sortOrder: 1,
        })
        .returning();
      // A class without any entry must not break the aggregate (all-NULL entry row of the left join).
      await db.insert(eventClasses).values({
        organizationId: org,
        eventId: event!.id,
        name: 'Leer',
        code: `EM-${suffix}`,
        vehicleType: 'car',
        maxParticipants: null,
        sortOrder: 2,
      });
      const [person] = await db
        .insert(people)
        .values({
          organizationId: org,
          firstName: 'Ada',
          lastName: 'Driver',
          email: 'ada@example.test',
          emailNormalized: 'ada@example.test',
        })
        .returning();
      const [vehicle] = await db
        .insert(vehicles)
        .values({ organizationId: org, make: 'Race', model: 'Car' })
        .returning();
      const [paidGroup, openGroup, freeGroup] = await Promise.all(
        [0, 1, 2].map(async () => {
          const [group] = await db
            .insert(registrationGroups)
            .values({
              organizationId: org!,
              eventId: event!.id,
              personId: person!.id,
            })
            .returning();
          return group!;
        }),
      );
      const add = async (
        group: { id: string },
        n: number,
        acceptanceStatus: string,
        extra: Partial<typeof entries.$inferInsert> = {},
      ) =>
        db.insert(entries).values({
          organizationId: org!,
          eventId: event!.id,
          classId: gt!.id,
          registrationGroupId: group.id,
          driverPersonId: person!.id,
          vehicleId: vehicle!.id,
          orgaCode: `OVP-${suffix}-${n}`,
          acceptanceStatus,
          ...extra,
        });
      await add(paidGroup!, 1, 'accepted', {
        assignedStartNumber: '7',
        priceSnapshot: snapshot(5000),
        priceSnapshotVersion: '1',
      });
      await add(openGroup!, 2, 'accepted', {
        priceSnapshot: snapshot(4000),
        priceSnapshotVersion: '1',
      });
      await add(freeGroup!, 3, 'waitlisted', {
        priceSnapshot: snapshot(3000),
        priceSnapshotVersion: '1',
      });
      await add(freeGroup!, 4, 'withdrawn', {
        priceSnapshot: snapshot(2000),
        priceSnapshotVersion: '1',
      });
      const [paidInvoice] = await db
        .insert(invoices)
        .values({
          organizationId: org,
          eventId: event!.id,
          registrationGroupId: paidGroup!.id,
          totalCents: 5000,
          currency: 'EUR',
          paymentReference: `P1-${suffix}`,
          status: 'paid',
        })
        .returning();
      await db.insert(invoices).values({
        organizationId: org,
        eventId: event!.id,
        registrationGroupId: openGroup!.id,
        totalCents: 4000,
        currency: 'EUR',
        paymentReference: `P2-${suffix}`,
        status: 'open',
      });
      await db.insert(invoicePayments).values({
        organizationId: org,
        invoiceId: paidInvoice!.id,
        amountCents: 5000,
        method: 'transfer',
        actor: 'test',
        reason: 'fixture',
      });
      const ctx = createRequestContext({
        deploymentMode: 'cloud',
        organizationId: organizationId(org),
        permissions: new Set(['entry:read']),
        capabilities: new Set(),
        correlationId: suffix,
      });
      const repository = createOverviewRepository(db);
      const now = new Date();
      const result = await repository.getEventOverview(
        ctx,
        event!.id,
        new Date('2030-05-20T10:00:00.000Z'),
      );
      if (!result.ok) throw new Error('overview missing');
      const overview = result.overview;
      expect(overview.phase).toEqual({
        key: 'registration-open',
        milestone: { kind: 'registration-closes', on: '2030-05-31', days: 11 },
      });
      expect(overview.money).toEqual({
        invoicedCents: 9000,
        receivedCents: 5000,
        openCents: 4000,
        currency: 'EUR',
      });
      expect(overview.openPayments).toEqual({
        count: 1,
        amountCents: 4000,
        currency: 'EUR',
      });
      expect(overview.readiness).toEqual({
        holdingPlace: 3,
        accepted: 2,
        paid: 1,
        documentsComplete: 0,
        startNumbered: 1,
        waiverReceived: 0,
        waiverMode: 'on_site',
      });
      expect(overview.documents).toEqual({ total: 3, complete: 0 });
      expect(overview.classes).toEqual([
        {
          classId: gt!.id,
          name: 'GT',
          occupied: 2,
          capacity: 2,
          waitlisted: 1,
          // Waitlisted (no start fee yet) and withdrawn entries carry no fee here.
          revenueCents: 9000,
        },
        {
          classId: expect.any(String),
          name: 'Leer',
          occupied: 0,
          capacity: null,
          waitlisted: 0,
          revenueCents: 0,
        },
      ]);
      expect(overview.setup).toBeNull();
      expect(overview.closing).toEqual({
        refundsOpenCount: 0,
        participantDeleteOn: '2031-06-11',
      });
      // 14 days, oldest first, ending on the local day of `now`; today's four entries sit in the last bucket.
      expect(overview.registrationTrend).toHaveLength(14);
      const today = new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Europe/Berlin',
      }).format(new Date());
      expect(overview.registrationTrend.at(-1)?.date).toBe(
        new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Berlin' }).format(
          new Date('2030-05-20T10:00:00.000Z'),
        ),
      );
      expect(
        overview.registrationTrend.reduce((sum, day) => sum + day.count, 0),
      ).toBe(0);
      const current = await repository.getEventOverview(ctx, event!.id, now);
      if (!current.ok) throw new Error('overview missing');
      expect(current.overview.registrationTrend.at(-1)).toEqual({
        date: today,
        count: 4,
      });
      // Closing the event after its last day moves the phase on and shows the data-deletion date.
      await db
        .update(events)
        .set({ status: 'completed' })
        .where(eq(events.id, event!.id));
      const completed = await repository.getEventOverview(
        ctx,
        event!.id,
        new Date('2030-06-20T10:00:00.000Z'),
      );
      if (!completed.ok) throw new Error('overview missing');
      expect(completed.overview.phase).toEqual({
        key: 'completion',
        milestone: { kind: 'data-deletion', on: '2031-06-11', days: 356 },
      });
      // A draft shows what is still missing before opening; nothing is stored or proposed.
      await db
        .update(events)
        .set({ status: 'draft' })
        .where(eq(events.id, event!.id));
      const draft = await repository.getEventOverview(ctx, event!.id, now);
      if (!draft.ok) throw new Error('overview missing');
      expect(draft.overview.setup?.map((item) => item.key)).toEqual([
        'basics',
        'classes',
        'payments',
        'legal',
      ]);
      expect(
        draft.overview.setup?.filter((item) => item.done).map((i) => i.key),
      ).not.toContain('classes');
      expect(draft.overview.phase.key).toBe('preparation');
    } finally {
      if (org) {
        await db.transaction(async (tx) => {
          await tx.execute(
            sql`select set_config('app.event_maintenance','on',true)`,
          );
          await tx
            .update(events)
            .set({ status: 'closed' })
            .where(eq(events.organizationId, org!));
        });
        await db.delete(events).where(eq(events.organizationId, org));
        await db.delete(organizations).where(eq(organizations.id, org));
      }
      await pool.end();
    }
  });
});

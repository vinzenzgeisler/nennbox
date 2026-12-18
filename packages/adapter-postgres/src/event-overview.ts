import { entryStatusCategory } from './entry-status-category.js';
import { entryHoldsClassSeat, entryHoldsPlace } from './entry-occupancy.js';
import { and, eq, sql } from 'drizzle-orm';
import {
  deriveEventPhase,
  localDay,
  planEventRetention,
  type EventStatus,
  type OverviewRepository,
} from '@nennbox/core';
import { events, eventClasses } from './schema/organization.js';
import { entries } from './schema/entries.js';
import type { Database } from './database.js';
import { missingRequiredDocuments } from './sql-helpers.js';
import {
  loadReadiness,
  loadRefundsOpenCount,
  loadRegistrationTrend,
  loadSetupChecklist,
} from './event-overview-figures.js';
import { loadInvoiceTotals } from './payments/payments-overview.js';

const EVENT_QUERY_LIMIT = 1;
const MILLISECONDS_PER_DAY = 24 * 60 * 60 * 1000;

export function createOverviewRepository(db: Database): OverviewRepository {
  return {
    getEventOverview: async (ctx, eventId, now) => {
      const [event] = await db
        .select({
          id: events.id,
          status: events.status,
          startsOn: events.startsOn,
          endsOn: events.endsOn,
          registrationOpensAt: events.registrationOpensAt,
          registrationClosesAt: events.registrationClosesAt,
          timeZone: sql<string>`(select timezone from organization where id = ${events.organizationId})`,
          retentionMonths: sql<number>`(select participant_retention_months from organization where id = ${events.organizationId})`,
          currency: sql<string>`(select currency from organization where id = ${events.organizationId})`,
        })
        .from(events)
        .where(
          and(
            eq(events.organizationId, ctx.organizationId),
            eq(events.id, eventId),
          ),
        )
        .limit(EVENT_QUERY_LIMIT);
      if (!event) return { ok: false, error: 'event-not-found' };

      const statusCategory = entryStatusCategory();
      // The class query left-joins entries: a class without entries has an all-NULL entry row,
      // and the category function raises on unknown (here NULL) statuses.
      const classCategory = sql`case when ${entries.id} is null then null else ${statusCategory} end`;
      const today = localDay(now, event.timeZone);
      const participantDeleteOn = planEventRetention(
        event.endsOn,
        event.retentionMonths,
      ).participantDeleteOn;
      const phase = deriveEventPhase(
        {
          status: event.status as EventStatus,
          registrationOpensAt: event.registrationOpensAt?.toISOString() ?? null,
          registrationClosesAt:
            event.registrationClosesAt?.toISOString() ?? null,
          startsOn: event.startsOn,
          endsOn: event.endsOn,
        },
        now,
        event.timeZone,
        participantDeleteOn,
      );
      const [
        statusRows,
        classRows,
        invoiceTotals,
        [missingDocuments],
        trend,
        readiness,
        refundsOpenCount,
        setup,
      ] = await Promise.all([
        db
          .select({
            status: statusCategory,
            count: sql<number>`count(*)::int`,
            unverified: sql<number>`count(*) filter (where ${entries.verificationStatus} = 'unverified')::int`,
          })
          .from(entries)
          .leftJoin(
            sql`entry_workflow_revision workflow_revision`,
            sql`workflow_revision.organization_id = ${entries.organizationId} and workflow_revision.id = ${entries.workflowRevisionId}`,
          )
          .where(
            and(
              eq(entries.organizationId, ctx.organizationId),
              eq(entries.eventId, eventId),
              sql`${entries.deletedAt} is null`,
            ),
          )
          .groupBy(statusCategory),
        db
          .select({
            classId: eventClasses.id,
            name: eventClasses.name,
            capacity: eventClasses.maxParticipants,
            occupied: sql<number>`(count(${entries.id}) filter (where ${entryHoldsClassSeat(sql`now()`, classCategory)}))::int`,
            waitlisted: sql<number>`(count(${entries.id}) filter (where ${classCategory} = 'waitlisted'))::int`,
            // Fees of the places the class holds, from the price snapshot each entry carries.
            revenueCents: sql<number>`coalesce(sum((${entries.priceSnapshot}->>'totalCents')::int) filter (where ${entryHoldsPlace(classCategory)} and ${classCategory} <> 'waitlisted'), 0)::int`,
          })
          .from(eventClasses)
          .leftJoin(
            entries,
            and(
              eq(entries.organizationId, eventClasses.organizationId),
              eq(entries.eventId, eventClasses.eventId),
              eq(entries.classId, eventClasses.id),
              sql`${entries.deletedAt} is null`,
            ),
          )
          .where(
            and(
              eq(eventClasses.organizationId, ctx.organizationId),
              eq(eventClasses.eventId, eventId),
            ),
          )
          .groupBy(eventClasses.id)
          .orderBy(eventClasses.sortOrder, eventClasses.name),
        loadInvoiceTotals(db, ctx.organizationId, eventId),
        db
          .select({ count: sql<number>`count(*)::int` })
          .from(entries)
          .where(
            and(
              eq(entries.organizationId, ctx.organizationId),
              eq(entries.eventId, eventId),
              sql`${entries.deletedAt} is null`,
              missingRequiredDocuments(),
            ),
          ),
        loadRegistrationTrend(
          db,
          ctx.organizationId,
          eventId,
          today,
          event.timeZone,
        ),
        loadReadiness(db, ctx.organizationId, eventId),
        loadRefundsOpenCount(db, ctx.organizationId, eventId),
        phase.key === 'preparation'
          ? loadSetupChecklist(db, ctx.organizationId, eventId)
          : Promise.resolve(null),
      ]);
      const unverifiedCount = statusRows.reduce(
        (total, row) => total + row.unverified,
        0,
      );
      const daysUntilRegistrationCloses = event.registrationClosesAt
        ? Math.max(
            0,
            Math.ceil(
              (event.registrationClosesAt.getTime() - now.getTime()) /
                MILLISECONDS_PER_DAY,
            ),
          )
        : null;
      return {
        ok: true,
        overview: {
          eventId: event.id,
          statuses: Object.fromEntries(
            statusRows.map((row) => [row.status, row.count]),
          ),
          openPayments: {
            count: invoiceTotals.open_count,
            amountCents: invoiceTotals.open,
            currency: event.currency,
          },
          money: {
            invoicedCents: invoiceTotals.invoiced,
            receivedCents: invoiceTotals.received,
            openCents: invoiceTotals.open,
            currency: event.currency,
          },
          classes: classRows,
          phase,
          registrationTrend: trend,
          ...readiness,
          setup,
          closing: { refundsOpenCount, participantDeleteOn },
          daysUntilRegistrationCloses,
          missingDocuments: { count: missingDocuments?.count ?? 0 },
          warnings:
            unverifiedCount > 0
              ? [
                  {
                    type: 'unverified-email',
                    count: unverifiedCount,
                    filter: { verificationStatus: 'unverified', eventId },
                  },
                ]
              : [],
        },
      };
    },
  };
}

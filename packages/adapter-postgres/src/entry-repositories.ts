import type { Database } from './database.js';
import { entryExportPredicates } from './entry-export-predicates.js';

import { people, vehicles, entries } from './schema/entries.js';
import { eventClasses } from './schema/organization.js';
import { eq, and } from 'drizzle-orm';

import { sql } from 'drizzle-orm';

export function createEntryExportRepository(
  db: Database,
): import('@nennbox/core').EntryExportRepository {
  return {
    listByEvent: async (ctx, eventId, filters) => {
      const predicates = entryExportPredicates(ctx, eventId, filters);
      const rows = await db
        .select({
          driverFirst: people.firstName,
          driverLast: people.lastName,
          make: vehicles.make,
          model: vehicles.model,
          className: eventClasses.name,
          startNumber: entries.assignedStartNumber,
          orgaCode: entries.orgaCode,
          status: entries.acceptanceStatus,
          statusLabelDe: sql<string>`(select s.value->'labels'->>'de' from entry_workflow_revision r cross join lateral jsonb_array_elements(r.workflow->'statuses') s(value) where r.organization_id = ${entries.organizationId} and r.id = ${entries.workflowRevisionId} and coalesce(s.value->>'id', s.value->>'key') = ${entries.acceptanceStatus})`,
          priceCents: sql<
            number | null
          >`coalesce((select i.total_cents from invoice i where i.organization_id = ${entries.organizationId} and i.registration_group_id = ${entries.registrationGroupId}), registration_collectible_total(${entries.organizationId}, ${entries.registrationGroupId}, ${entries.priceSnapshot}))`,
        })
        .from(entries)
        .innerJoin(
          people,
          and(
            eq(people.organizationId, entries.organizationId),
            eq(people.id, entries.driverPersonId),
          ),
        )
        .innerJoin(
          vehicles,
          and(
            eq(vehicles.organizationId, entries.organizationId),
            eq(vehicles.id, entries.vehicleId),
          ),
        )
        .innerJoin(
          eventClasses,
          and(
            eq(eventClasses.organizationId, entries.organizationId),
            eq(eventClasses.eventId, entries.eventId),
            eq(eventClasses.id, entries.classId),
          ),
        )
        .where(and(...predicates));
      return rows.map((row) => ({
        driver: `${row.driverFirst} ${row.driverLast}`,
        vehicle: `${row.make} ${row.model}`,
        class: row.className,
        startNumber: row.startNumber,
        orgaCode: row.orgaCode,
        status: row.status,
        statusLabelDe: row.statusLabelDe,
        priceCents: row.priceCents,
      }));
    },
  };
}

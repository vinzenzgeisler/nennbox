import { waiverReceivedPredicate } from './waiver-receipt.js';
import { eq, ilike, inArray, sql } from 'drizzle-orm';
import {
  normalizeOrgaCode,
  type EntryExportFilters,
  type RequestContext,
} from '@nennbox/core';
import { entries, people, vehicles } from './schema/entries.js';
import { eventClasses } from './schema/organization.js';
import { anyOf, missingRequiredDocuments } from './sql-helpers.js';

export function entryExportPredicates(
  ctx: RequestContext,
  eventId: string,
  filters: EntryExportFilters,
) {
  const predicates = [
    eq(entries.organizationId, ctx.organizationId),
    eq(entries.eventId, eventId),
    sql`${entries.deletedAt} is null`,
  ];
  if (filters.entryIds)
    predicates.push(
      filters.entryIds.length
        ? inArray(entries.id, [...filters.entryIds])
        : sql`false`,
    );
  if (filters.acceptedOnly)
    predicates.push(
      sql`exists (select 1 from entry_workflow_revision r cross join lateral jsonb_array_elements(r.workflow->'statuses') s(value) where r.id = ${entries.workflowRevisionId} and r.organization_id = ${entries.organizationId} and coalesce(s.value->>'id', s.value->>'key') = ${entries.acceptanceStatus} and s.value->>'category' = 'accepted')`,
    );
  if (filters.entryId) predicates.push(eq(entries.id, filters.entryId));
  if (filters.waiverReceived !== undefined)
    predicates.push(waiverReceivedPredicate(filters.waiverReceived));
  if (filters.missingDocuments) predicates.push(missingRequiredDocuments());
  if (filters.classId) predicates.push(eq(entries.classId, filters.classId));
  if (filters.acceptanceStatus)
    predicates.push(eq(entries.acceptanceStatus, filters.acceptanceStatus));
  if (filters.verificationStatus)
    predicates.push(eq(entries.verificationStatus, filters.verificationStatus));
  if (filters.paymentStatus === 'not_required')
    predicates.push(
      sql`not exists (select 1 from invoice i where i.organization_id = ${entries.organizationId} and i.registration_group_id = ${entries.registrationGroupId})`,
    );
  else if (filters.paymentStatus === 'not_relevant')
    predicates.push(
      sql`exists (select 1 from invoice i where i.organization_id = ${entries.organizationId} and i.registration_group_id = ${entries.registrationGroupId} and i.status = 'cancelled')`,
    );
  else if (filters.paymentStatus === 'outstanding')
    predicates.push(
      sql`exists (select 1 from invoice i where i.organization_id = ${entries.organizationId} and i.registration_group_id = ${entries.registrationGroupId} and i.status in ('open', 'partially_paid'))`,
    );
  else if (filters.paymentStatus)
    predicates.push(
      sql`exists (select 1 from invoice i where i.organization_id = ${entries.organizationId} and i.registration_group_id = ${entries.registrationGroupId} and i.status = ${filters.paymentStatus})`,
    );
  const search = filters.search?.trim();
  if (search)
    for (const token of search.split(/\s+/)) {
      const pattern = `%${token.replace(/[\\%_]/g, '\\$&')}%`;
      predicates.push(
        anyOf(
          ilike(entries.requestedStartNumber, pattern),
          ilike(entries.assignedStartNumber, pattern),
          ilike(
            entries.orgaCode,
            `%${normalizeOrgaCode(token).replace(/[\\%_]/g, '\\$&')}%`,
          ),
          sql`${entries.id}::text ilike ${pattern}`,
          ilike(people.firstName, pattern),
          ilike(people.lastName, pattern),
          ilike(vehicles.make, pattern),
          ilike(vehicles.model, pattern),
          ilike(vehicles.registration, pattern),
          ilike(eventClasses.name, pattern),
        ),
      );
    }
  return predicates;
}

import {
  refundPending,
  projectPendingRefund,
} from './entry-refund-projection.js';
import { entries } from './schema/entries.js';
import {
  organizationId,
  projectStartNumber,
  defaultEntryWorkflow,
  projectEntryStatuses,
  defaultEntryStatusDimensionConfig,
} from '@nennbox/core';
import type { Database } from './database.js';
import type { RequestContext } from '@nennbox/core';
import { sql } from 'drizzle-orm';
import {
  eventEntryStatusDimensionConfigs,
  entryStatusDimensionValues,
} from './schema/status.js';
import { eq, and, inArray } from 'drizzle-orm';
import { invoices } from './schema/billing.js';
import { events } from './schema/organization.js';
import { eventEntryDocumentTypes, entryDocuments } from './schema/documents.js';
import { waiverPolicies, waiverPolicyFor } from './entry-waiver-policy.js';
import { projectEntryDocumentLines } from './entry-document-projection.js';
import { entryPassengers } from './schema/passengers.js';

export function mapEntry(
  row: typeof entries.$inferSelect,
): import('@nennbox/core').Entry {
  return {
    id: row.id,
    eventId: row.eventId,
    classId: row.classId,
    registrationGroupId: row.registrationGroupId,
    driverPersonId: row.driverPersonId,
    vehicleId: row.vehicleId,
    requestedStartNumber: row.requestedStartNumber,
    ...projectStartNumber(row),
    waitlistPosition: row.waitlistPosition,
    waitlistConfirmationDeadline:
      row.waitlistConfirmationDeadline?.toISOString() ?? null,
    orgaCode: row.orgaCode,
    waiverReceived: false,
    priceSnapshotVersion: row.priceSnapshotVersion,
    formSnapshotVersion: row.formSnapshotVersion,
    priceSnapshot: row.priceSnapshot,
    deletionReason: row.deletionReason,
    organizationId: organizationId(row.organizationId),
    verificationStatus:
      row.verificationStatus as import('@nennbox/core').Entry['verificationStatus'],
    acceptanceStatus:
      row.acceptanceStatus as import('@nennbox/core').Entry['acceptanceStatus'],
    createdAt: row.createdAt.toISOString(),
    revision: row.revision,
    deletedAt: row.deletedAt?.toISOString() ?? null,
  };
}

export async function projectEntryRows(
  db: Pick<Database, 'select' | 'execute'>,
  ctx: RequestContext,
  rows: readonly (typeof entries.$inferSelect)[],
): Promise<import('@nennbox/core').Entry[]> {
  if (!rows.length) return [];
  const ids = [...new Set(rows.map((row) => row.id))];
  const revisionIds = [
    ...new Set(
      rows
        .map((row) => row.workflowRevisionId)
        .filter((id): id is string => id !== null),
    ),
  ];
  const eventIds = [...new Set(rows.map((row) => row.eventId))];
  const groupIds = [...new Set(rows.map((row) => row.registrationGroupId))];
  const inSql = (values: readonly string[]) =>
    sql`(${sql.join(
      values.map((value) => sql`${value}`),
      sql`, `,
    )})`;
  const [
    workflowResult,
    configs,
    states,
    invoiceRows,
    eventRows,
    starterResult,
    documentTypes,
    documentRows,
    passengerRows,
  ] = await Promise.all([
    revisionIds.length
      ? db.execute(sql`
            SELECT id, workflow FROM entry_workflow_revision
            WHERE organization_id=${ctx.organizationId} AND id IN ${inSql(revisionIds)}
          `)
      : Promise.resolve({ rows: [] }),
    db
      .select({
        eventId: eventEntryStatusDimensionConfigs.eventId,
        config: eventEntryStatusDimensionConfigs.config,
      })
      .from(eventEntryStatusDimensionConfigs)
      .where(
        and(
          eq(
            eventEntryStatusDimensionConfigs.organizationId,
            ctx.organizationId,
          ),
          inArray(eventEntryStatusDimensionConfigs.eventId, eventIds),
        ),
      ),
    db
      .select({
        entryId: entryStatusDimensionValues.entryId,
        dimension: entryStatusDimensionValues.dimension,
        value: entryStatusDimensionValues.value,
      })
      .from(entryStatusDimensionValues)
      .where(
        and(
          eq(entryStatusDimensionValues.organizationId, ctx.organizationId),
          inArray(entryStatusDimensionValues.entryId, ids),
        ),
      ),
    db
      .select({
        registrationGroupId: invoices.registrationGroupId,
        status: invoices.status,
        refundPending,
      })
      .from(invoices)
      .where(
        and(
          eq(invoices.organizationId, ctx.organizationId),
          inArray(invoices.registrationGroupId, groupIds),
        ),
      ),
    db
      .select({
        id: events.id,
        registrationClosesAt: events.registrationClosesAt,
        startsOn: events.startsOn,
        waiverMode: events.waiverMode,
      })
      .from(events)
      .where(
        and(
          eq(events.organizationId, ctx.organizationId),
          inArray(events.id, eventIds),
        ),
      ),
    db.execute(sql`
        SELECT id, event_id, driver_person_id, assigned_start_number
        FROM entry WHERE organization_id=${ctx.organizationId}
          AND event_id IN ${inSql(eventIds)} AND deleted_at IS NULL
      `),
    db
      .select()
      .from(eventEntryDocumentTypes)
      .where(
        and(
          eq(eventEntryDocumentTypes.organizationId, ctx.organizationId),
          inArray(eventEntryDocumentTypes.eventId, eventIds),
          eq(eventEntryDocumentTypes.enabled, true),
        ),
      ),
    db
      .select()
      .from(entryDocuments)
      .where(
        and(
          eq(entryDocuments.organizationId, ctx.organizationId),
          inArray(entryDocuments.entryId, ids),
        ),
      )
      .orderBy(
        sql`${entryDocuments.uploadedAt} desc`,
        sql`${entryDocuments.id} desc`,
      ),
    db
      .select({ entryId: entryPassengers.entryId })
      .from(entryPassengers)
      .where(
        and(
          eq(entryPassengers.organizationId, ctx.organizationId),
          inArray(entryPassengers.entryId, ids),
        ),
      ),
  ]);
  const passengerEntryIds = new Set(passengerRows.map((row) => row.entryId));
  type WorkflowRow = {
    id: string;
    workflow: import('@nennbox/core').EntryWorkflow;
  };
  type StarterRow = {
    id: string;
    event_id: string;
    driver_person_id: string;
    assigned_start_number: string | null;
  };
  const workflowMap = new Map(
    (workflowResult as unknown as { rows: WorkflowRow[] }).rows.map((row) => [
      row.id,
      row.workflow,
    ]),
  );
  const starterGroups = new Map<string, StarterRow[]>();
  for (const starter of (starterResult as unknown as { rows: StarterRow[] })
    .rows) {
    const key = `${starter.event_id}:${starter.driver_person_id}`;
    const group = starterGroups.get(key) ?? [];
    group.push(starter);
    starterGroups.set(key, group);
  }
  const configMap = new Map(configs.map((row) => [row.eventId, row.config]));
  const stateMap = new Map(
    states.map((row) => [`${row.entryId}:${row.dimension}`, row.value]),
  );
  const invoiceMap = new Map(
    invoiceRows.map((row) => [row.registrationGroupId, row.status]),
  );
  const typeMap = new Map<string, typeof documentTypes>();
  for (const type of documentTypes) {
    const types = typeMap.get(type.eventId) ?? [];
    types.push(type);
    typeMap.set(type.eventId, types);
  }
  const closeMap = new Map(
    eventRows.map((row) => [row.id, row.registrationClosesAt]),
  );
  const waiverMap = waiverPolicies(eventRows);
  return rows.map((row) => {
    const rawHints = row.statusHints ?? {
      double_starter: false,
      passenger: false,
      late_entry: false,
    };
    const closesAt = closeMap.get(row.eventId);
    const relatedEntries = (
      starterGroups.get(`${row.eventId}:${row.driverPersonId}`) ?? []
    )
      .filter((starter) => starter.id !== row.id)
      .sort((a, b) => a.id.localeCompare(b.id))
      .map((starter) => ({
        entryId: starter.id,
        startNumber: starter.assigned_start_number,
      }));
    const hints = {
      double_starter: rawHints.double_starter || relatedEntries.length > 0,
      passenger: rawHints.passenger || passengerEntryIds.has(row.id),
      late_entry:
        rawHints.late_entry || Boolean(closesAt && row.createdAt > closesAt),
    };
    const invoiceStatus = invoiceMap.get(row.registrationGroupId);
    const paymentStatus =
      invoiceStatus === undefined
        ? 'not_required'
        : invoiceStatus === 'cancelled'
          ? 'not_relevant'
          : invoiceStatus;
    const statusProjection = projectPendingRefund(
      projectEntryStatuses({
        workflow:
          workflowMap.get(row.workflowRevisionId ?? '') ?? defaultEntryWorkflow,
        acceptanceStatus: row.acceptanceStatus,
        paymentStatus,
        technicalStatus:
          stateMap.get(`${row.id}:technical_inspection`) ?? 'not_relevant',
        waiverStatus: stateMap.get(`${row.id}:waiver`) ?? 'not_relevant',
        emailStatus: row.verificationStatus,
        config: configMap.get(row.eventId) ?? defaultEntryStatusDimensionConfig,
        ...waiverPolicyFor(waiverMap, row.eventId),
        hints,
        doubleStarterEntries: relatedEntries,
      }),
      invoiceRows.find(
        (invoice) => invoice.registrationGroupId === row.registrationGroupId,
      )?.refundPending ?? 'active',
    );
    const documentProjection = projectEntryDocumentLines(
      row.id,
      typeMap.get(row.eventId) ?? [],
      documentRows,
      statusProjection.dimensions,
    );
    return {
      ...mapEntry(row),
      waiverReceived: ['f_signed', 'bf_signed'].includes(
        stateMap.get(`${row.id}:waiver`) ?? '',
      ),
      statusProjection: {
        ...statusProjection,
        documents: {
          complete: documentProjection.uploadedRequiredCount,
          total: documentProjection.requiredCount,
        },
      },
      documentProjection,
    };
  });
}

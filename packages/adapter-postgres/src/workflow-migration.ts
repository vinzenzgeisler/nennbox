import { createHash } from 'node:crypto';
import { sql } from 'drizzle-orm';
import {
  EntryWorkflowConflictError,
  normalizeEntryWorkflow,
  validateEntryWorkflow,
  type EntryWorkflow,
  type EntryWorkflowSaveOptions,
  type RequestContext,
  type EntryWorkflowCategory,
  type EntryWorkflowMigrationPreview,
} from '@nennbox/core';
import type { Database } from './database.js';

type Tx = Parameters<Parameters<Database['transaction']>[0]>[0];
type Current = {
  id: string;
  organization_id: string;
  event_id: string;
  version: number;
  workflow: EntryWorkflow;
};

async function lockCurrent(tx: Tx, ctx: RequestContext, eventId: string) {
  // Event lock also serializes first-override creation and keeps tenant denial opaque.
  const event = await tx.execute(
    sql`SELECT id FROM event WHERE organization_id=${ctx.organizationId} AND id=${eventId} FOR UPDATE`,
  );
  if (!event.rows.length) return null;
  const result =
    await tx.execute(sql`SELECT r.id,r.organization_id,r.event_id,r.version,r.workflow
    FROM entry_workflow_current c JOIN entry_workflow_revision r ON r.organization_id=c.organization_id AND r.id=c.workflow_revision_id
    WHERE c.organization_id=${ctx.organizationId} AND c.event_id=${eventId} FOR UPDATE OF c`);
  if (result.rows.length) return result.rows[0] as unknown as Current;
  const inherited =
    await tx.execute(sql`SELECT r.id,r.organization_id,r.event_id,r.version,r.workflow
    FROM entry_workflow_current c JOIN entry_workflow_revision r ON r.organization_id=c.organization_id AND r.id=c.workflow_revision_id
    WHERE c.organization_id=${ctx.organizationId} AND c.event_id IS NULL FOR UPDATE OF c`);
  return (inherited.rows[0] as unknown as Current) ?? null;
}

async function preview(
  tx: Tx,
  ctx: RequestContext,
  eventId: string,
  old: Current,
  workflow: EntryWorkflow,
  expectedRevisionId: string,
  mapping: Readonly<Record<string, string>> = {},
): Promise<EntryWorkflowMigrationPreview> {
  if (old.id !== expectedRevisionId)
    throw new EntryWorkflowConflictError(['stale_revision']);
  const errors = [...validateEntryWorkflow(workflow)];
  const targets = new Map(workflow.statuses.map((s) => [s.id ?? s.key, s]));
  for (const [source, target] of Object.entries(mapping)) {
    if (!targets.has(target))
      errors.push(`invalid_mapping_target:${source}:${target}`);
  }
  // Lock rows before grouping: concurrent transitions/deletions cannot invalidate the plan.
  const rows =
    await tx.execute(sql`SELECT e.id,e.revision,e.workflow_revision_id,e.acceptance_status,r.workflow
    FROM entry e JOIN entry_workflow_revision r ON r.organization_id=e.organization_id AND r.id=e.workflow_revision_id
    WHERE e.organization_id=${ctx.organizationId} AND e.event_id=${eventId} AND e.deleted_at IS NULL ORDER BY e.id FOR UPDATE OF e`);
  const grouped = new Map<
    string,
    {
      revisionId: string;
      statusId: string;
      category: EntryWorkflowCategory;
      count: number;
      targetStatusId: string;
    }
  >();
  for (const value of rows.rows) {
    const row = value as unknown as {
      workflow_revision_id: string;
      acceptance_status: string;
      workflow: EntryWorkflow;
    };
    const statusId = row.acceptance_status;
    const source = row.workflow.statuses.find(
      (s) => (s.id ?? s.key) === statusId,
    );
    const targetStatusId = Object.hasOwn(mapping, statusId)
      ? mapping[statusId]!
      : statusId;
    const target = targets.get(targetStatusId);
    if (!source) errors.push(`unknown_pinned_status:${statusId}`);
    if (!target) errors.push(`mapping_required:${statusId}`);
    // Migration is configuration-only, not an admission/refund/capacity operation.
    if (source && target && source.category !== target.category)
      errors.push(`category_change:${statusId}:${targetStatusId}`);
    const key = `${row.workflow_revision_id}:${statusId}`;
    const existing = grouped.get(key);
    if (existing) existing.count++;
    else if (source)
      grouped.set(key, {
        revisionId: row.workflow_revision_id,
        statusId,
        category: source.category,
        count: 1,
        targetStatusId,
      });
  }
  return {
    expectedRevisionId: old.id,
    affectedEntries: rows.rows.length,
    fingerprint: createHash('sha256')
      .update(
        JSON.stringify({
          revision: old.id,
          workflow: normalizeEntryWorkflow(workflow),
          mapping: Object.entries(mapping).sort(([a], [b]) =>
            a.localeCompare(b),
          ),
          entries: rows.rows,
        }),
      )
      .digest('hex'),
    statuses: [...grouped.values()],
    errors: [...new Set(errors)],
  };
}

export async function previewWorkflowMigration(
  db: Database,
  ctx: RequestContext,
  eventId: string,
  workflow: EntryWorkflow,
  expectedRevisionId: string,
  mapping?: Readonly<Record<string, string>>,
) {
  return db.transaction(async (tx) => {
    const old = await lockCurrent(tx, ctx, eventId);
    return old
      ? preview(tx, ctx, eventId, old, workflow, expectedRevisionId, mapping)
      : null;
  });
}

export async function saveEventWorkflow(
  db: Database,
  ctx: RequestContext,
  eventId: string,
  workflow: EntryWorkflow,
  actor: string,
  reason: string,
  options?: EntryWorkflowSaveOptions,
) {
  const errors = validateEntryWorkflow(workflow);
  if (errors.length) throw new EntryWorkflowConflictError(errors);
  return db.transaction(async (tx) => {
    const old = await lockCurrent(tx, ctx, eventId);
    if (!old) return null;
    if (!options?.expectedRevisionId || !options.migration)
      throw new EntryWorkflowConflictError(['migration_precondition_required']);
    const plan = await preview(
      tx,
      ctx,
      eventId,
      old,
      workflow,
      options.expectedRevisionId,
      options.migration.statusMapping,
    );
    if (plan.errors.length) throw new EntryWorkflowConflictError(plan.errors);
    if (plan.affectedEntries !== options.migration.expectedAffectedEntries)
      throw new EntryWorkflowConflictError(['affected_entries_changed']);
    if (plan.fingerprint !== options.migration.expectedFingerprint)
      throw new EntryWorkflowConflictError(['migration_plan_changed']);
    const inserted =
      await tx.execute(sql`INSERT INTO entry_workflow_revision(organization_id,event_id,version,workflow,actor,reason)
      VALUES(${ctx.organizationId},${eventId},${old.version + 1},${JSON.stringify(normalizeEntryWorkflow(workflow))}::jsonb,${actor},${reason})
      RETURNING id,organization_id,event_id,version,workflow`);
    const revision = inserted.rows[0] as unknown as Current;
    await tx.execute(
      sql`INSERT INTO entry_workflow_current(organization_id,event_id,workflow_revision_id) VALUES(${ctx.organizationId},${eventId},${revision.id}) ON CONFLICT (organization_id, (COALESCE(event_id, '00000000-0000-0000-0000-000000000000'::uuid))) DO UPDATE SET workflow_revision_id=excluded.workflow_revision_id`,
    );
    await tx.execute(
      sql`INSERT INTO entry_workflow_audit(organization_id,event_id,workflow_revision_id,actor,reason) VALUES(${ctx.organizationId},${eventId},${revision.id},${actor},${reason})`,
    );
    if (plan) {
      for (const group of plan.statuses) {
        // Journal every repin, including unchanged status IDs; preserve historical revision.
        await tx.execute(sql`INSERT INTO entry_audit_event(organization_id,entry_id,transition,from_status,to_status,actor,reason,workflow_revision_id)
          SELECT organization_id,id,'acceptance',acceptance_status,${group.targetStatusId},${actor},${reason},workflow_revision_id
          FROM entry WHERE organization_id=${ctx.organizationId} AND event_id=${eventId} AND workflow_revision_id=${group.revisionId} AND acceptance_status=${group.statusId} AND deleted_at IS NULL`);
      }
      // Single UPDATE avoids remapping a target twice (e.g. a->b and b->c).
      const mapping = options.migration.statusMapping;
      await tx.execute(sql`UPDATE entry SET workflow_revision_id=${revision.id},
        acceptance_status=coalesce(${JSON.stringify(mapping)}::jsonb->>acceptance_status,acceptance_status),revision=revision+1
        WHERE organization_id=${ctx.organizationId} AND event_id=${eventId} AND deleted_at IS NULL`);
    }
    return revision;
  });
}

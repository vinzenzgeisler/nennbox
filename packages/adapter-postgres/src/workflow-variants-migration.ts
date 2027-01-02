import { expect } from 'vitest';
import type { EntryWorkflow } from '@nennbox/core';
import {
  previewWorkflowMigration,
  saveEventWorkflow,
} from './workflow-migration.js';
import type { VariantFixture } from './workflow-variants-fixture.js';
import {
  assertVariant,
  type Checkpoint,
} from './workflow-variants-invariants.js';

export async function migrateVariant(
  f: VariantFixture,
  liveId: string,
  checkpoint: Checkpoint,
) {
  let revision = f.revision;
  let workflow = f.workflow;
  const save = async (
    draft: EntryWorkflow,
    mapping: Record<string, string> = {},
  ) => {
    const before = await assertVariant(f, checkpoint);
    const plan = (await previewWorkflowMigration(
      f.db,
      f.ctx,
      f.event.id,
      draft,
      revision,
      mapping,
    ))!;
    expect(plan.errors).toEqual([]);
    expect(plan.affectedEntries).toBe(checkpoint.entries);
    const saved = (await saveEventWorkflow(
      f.db,
      f.ctx,
      f.event.id,
      draft,
      'quality-gate',
      'confirmed configuration change',
      {
        expectedRevisionId: revision,
        migration: {
          statusMapping: mapping,
          expectedAffectedEntries: plan.affectedEntries,
          expectedFingerprint: plan.fingerprint,
        },
      },
    ))!;
    const audit = (
      await f.pool.query(
        'SELECT entry_id,workflow_revision_id FROM entry_audit_event WHERE organization_id=$1 AND reason=$2 AND workflow_revision_id=$3',
        [f.org.id, 'confirmed configuration change', revision],
      )
    ).rows;
    expect(audit).toHaveLength(checkpoint.entries);
    expect(new Set(audit.map((a) => a.entry_id)).size).toBe(checkpoint.entries);
    revision = saved.id;
    workflow = draft;
    const pins = (
      await f.pool.query(
        'SELECT DISTINCT workflow_revision_id AS revision FROM entry WHERE organization_id=$1 AND event_id=$2',
        [f.org.id, f.event.id],
      )
    ).rows;
    expect(pins).toEqual([{ revision }]);
    const after = await assertVariant(f, checkpoint);
    for (const row of after.rows) expect(row.workflow).toEqual(draft);
    expect(after.claims).toEqual(before.claims);
    expect(after.invoices).toEqual(before.invoices);
  };
  // Adding a status is a normal revision activation, not an implicit admission.
  const source = f.variant.custom ? 'confirmed' : 'admitted';
  const added: EntryWorkflow = {
    ...workflow,
    statuses: [
      ...workflow.statuses,
      {
        id: 'admitted_extra',
        key: 'admitted_extra',
        category: 'accepted',
        meaning: 'done',
        labels: { de: 'Zusatz', en: 'Extra' },
        color: '#112233',
      },
    ],
    transitions: [
      ...workflow.transitions,
      { from: source, to: 'admitted_extra', reasonRequired: true },
      { from: 'admitted_extra', to: 'withdrawn', reasonRequired: true },
      ...(f.variant.rejection
        ? [{ from: 'admitted_extra', to: 'declined', reasonRequired: true }]
        : []),
    ],
  };
  await expect(
    saveEventWorkflow(
      f.db,
      f.ctx,
      f.event.id,
      added,
      'quality-gate',
      'unconfirmed',
    ),
  ).rejects.toMatchObject({ details: ['migration_precondition_required'] });
  await save(added);
  await f.move(liveId, 'admitted_extra');
  await assertVariant(f, checkpoint);
  await save({
    ...workflow,
    statuses: workflow.statuses.map((s) =>
      s.id === 'admitted_extra'
        ? {
            ...s,
            key: 'renamed-extra',
            labels: { de: 'Umbenannt', en: 'Renamed' },
          }
        : s,
    ),
  });
  const invalidCategory: EntryWorkflow = {
    ...workflow,
    statuses: workflow.statuses.map((s) =>
      s.id === 'admitted_extra' ? { ...s, category: 'pending' } : s,
    ),
  };
  const invalidPlan = (await previewWorkflowMigration(
    f.db,
    f.ctx,
    f.event.id,
    invalidCategory,
    revision,
  ))!;
  expect(invalidPlan.errors).toContain(
    'category_change:admitted_extra:admitted_extra',
  );
  const beforeRefusal = await assertVariant(f, checkpoint);
  await expect(
    saveEventWorkflow(
      f.db,
      f.ctx,
      f.event.id,
      invalidCategory,
      'quality-gate',
      'category refusal',
      {
        expectedRevisionId: revision,
        migration: {
          statusMapping: {},
          expectedAffectedEntries: checkpoint.entries,
          expectedFingerprint: invalidPlan.fingerprint,
        },
      },
    ),
  ).rejects.toMatchObject({
    details: ['category_change:admitted_extra:admitted_extra'],
  });
  expect(await assertVariant(f, checkpoint)).toEqual(beforeRefusal);
  // Presentation meaning can change; category/occupancy must not change with it.
  await save({
    ...workflow,
    statuses: workflow.statuses.map((s) =>
      s.id === 'admitted_extra' ? { ...s, meaning: 'in_progress' } : s,
    ),
  });
  const removed: EntryWorkflow = {
    ...workflow,
    statuses: workflow.statuses.filter((s) => s.id !== 'admitted_extra'),
    transitions: workflow.transitions.filter(
      (t) => t.from !== 'admitted_extra' && t.to !== 'admitted_extra',
    ),
  };
  const missing = (await previewWorkflowMigration(
    f.db,
    f.ctx,
    f.event.id,
    removed,
    revision,
  ))!;
  expect(missing.errors).toContain('mapping_required:admitted_extra');
  await expect(
    saveEventWorkflow(
      f.db,
      f.ctx,
      f.event.id,
      removed,
      'quality-gate',
      'missing mapping',
      {
        expectedRevisionId: revision,
        migration: {
          statusMapping: {},
          expectedAffectedEntries: checkpoint.entries,
          expectedFingerprint: missing.fingerprint,
        },
      },
    ),
  ).rejects.toMatchObject({ details: ['mapping_required:admitted_extra'] });
  await assertVariant(f, checkpoint);
  await save(removed, { admitted_extra: source });
  expect((await f.entries.getById(f.ctx, liveId))?.acceptanceStatus).toBe(
    source,
  );
  // Actual post-migration transitions, not only inspection of graph edges.
  await f.move(liveId, 'withdrawn');
  await assertVariant(f, { ...checkpoint, seats: 0 });
  await f.move(liveId, 'pending');
  await assertVariant(f, checkpoint);
  if (f.variant.preselection) {
    await f.move(liveId, 'review');
    await assertVariant(f, checkpoint);
  }
  await f.move(liveId, 'admitted');
  await assertVariant(f, checkpoint);
  if (f.variant.custom) {
    await f.move(liveId, 'confirmed');
    await assertVariant(f, checkpoint);
  }
}

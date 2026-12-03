import { describe, expect, it } from 'vitest';
import { EntryWorkflowConflictError, type EntryWorkflow } from '@nennbox/core';
import { createDatabase } from './database-service.js';
import { seedPaths, pathWorkflow } from './entry-status-path-fixture.js';
import {
  previewWorkflowMigration,
  saveEventWorkflow,
} from './workflow-migration.js';

const url = process.env.NENNBOX_TEST_DATABASE_URL;

async function withEvent(
  run: (
    s: Awaited<ReturnType<typeof seedPaths>>,
    db: Awaited<ReturnType<typeof createDatabase>>['db'],
    pool: Awaited<ReturnType<typeof createDatabase>>['pool'],
  ) => Promise<void>,
) {
  const { db, pool } = await createDatabase(url!);
  const s = await seedPaths(db, pool, 'workflow-migration');
  try {
    await run(s, db, pool);
  } finally {
    await s.cleanup();
    await pool.end();
  }
}

/** Acyclic variant of the fixture workflow; "ok-1" is relabelled in place. */
function renamed(): EntryWorkflow {
  // The shared fixture types categories as plain strings.
  const workflow = pathWorkflow() as unknown as EntryWorkflow;
  const order = workflow.statuses.map((status) => status.id);
  return {
    ...workflow,
    statuses: workflow.statuses.map((status) =>
      status.id === 'ok-1'
        ? { ...status, labels: { de: 'Zugelassen', en: 'Admitted' } }
        : status,
    ),
    transitions: workflow.transitions.filter(
      (t) => order.indexOf(t.from) < order.indexOf(t.to),
    ),
  };
}

describe.skipIf(!url)('workflow migration against postgres', () => {
  it('previews affected entries without changing anything', async () => {
    await withEvent(async (s, db, pool) => {
      await s.addEntry('ok-1');
      await s.addEntry('ok-1');
      await s.addEntry('pending');
      const plan = await previewWorkflowMigration(
        db,
        s.ctx,
        s.event.id,
        renamed(),
        s.revision,
      );
      expect(plan?.errors).toEqual([]);
      expect(plan?.affectedEntries).toBe(3);
      const { rows } = await pool.query(
        'SELECT count(*)::int AS n FROM entry_workflow_revision WHERE event_id=$1',
        [s.event.id],
      );
      expect(rows[0].n).toBe(2);
    });
  });

  it('repins entries to the new revision and journals every one', async () => {
    await withEvent(async (s, db, pool) => {
      const id = await s.addEntry('ok-1');
      await s.addEntry('pending');
      const saved = await saveEventWorkflow(
        db,
        s.ctx,
        s.event.id,
        renamed(),
        'tester',
        'rename',
        {
          expectedRevisionId: s.revision,
          migration: { statusMapping: {}, expectedAffectedEntries: 2 },
        },
      );
      const { rows } = await pool.query(
        'SELECT workflow_revision_id AS rev, acceptance_status AS status FROM entry WHERE event_id=$1',
        [s.event.id],
      );
      expect(rows).toHaveLength(2);
      for (const row of rows) expect(row.rev).toBe(saved!.id);
      expect(
        (
          await pool.query('SELECT acceptance_status FROM entry WHERE id=$1', [
            id,
          ])
        ).rows[0].acceptance_status,
      ).toBe('ok-1');
      const audit = await pool.query(
        'SELECT count(*)::int AS n FROM entry_audit_event WHERE workflow_revision_id=$1',
        [s.revision],
      );
      expect(audit.rows[0].n).toBe(2);
    });
  });

  it('rejects stale revisions and a changed entry count', async () => {
    await withEvent(async (s, db) => {
      await s.addEntry('ok-1');
      await expect(
        saveEventWorkflow(db, s.ctx, s.event.id, renamed(), 't', 'r', {
          expectedRevisionId: crypto.randomUUID(),
        }),
      ).rejects.toBeInstanceOf(EntryWorkflowConflictError);
      await expect(
        saveEventWorkflow(db, s.ctx, s.event.id, renamed(), 't', 'r', {
          expectedRevisionId: s.revision,
          migration: { statusMapping: {}, expectedAffectedEntries: 5 },
        }),
      ).rejects.toMatchObject({ details: ['affected_entries_changed'] });
    });
  });

  it('blocks removal of a status that entries still use', async () => {
    await withEvent(async (s, db, pool) => {
      await s.addEntry('ok-1');
      const workflow = renamed();
      const trimmed = {
        ...workflow,
        statuses: workflow.statuses.filter((x) => x.id !== 'ok-1'),
        transitions: workflow.transitions.filter(
          (x) => x.from !== 'ok-1' && x.to !== 'ok-1',
        ),
      };
      const plan = await previewWorkflowMigration(
        db,
        s.ctx,
        s.event.id,
        trimmed,
        s.revision,
      );
      expect(plan?.errors).toContain('mapping_required:ok-1');
      await expect(
        saveEventWorkflow(db, s.ctx, s.event.id, trimmed, 't', 'r', {
          expectedRevisionId: s.revision,
          migration: { statusMapping: {}, expectedAffectedEntries: 1 },
        }),
      ).rejects.toBeInstanceOf(EntryWorkflowConflictError);
      const { rows } = await pool.query(
        'SELECT workflow_revision_id AS rev FROM entry WHERE event_id=$1',
        [s.event.id],
      );
      expect(rows[0].rev).toBe(s.revision);
    });
  });
});

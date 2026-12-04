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
          migration: {
            statusMapping: {},
            expectedAffectedEntries: 2,
            expectedFingerprint: (await previewWorkflowMigration(
              db,
              s.ctx,
              s.event.id,
              renamed(),
              s.revision,
            ))!.fingerprint,
          },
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
          migration: {
            statusMapping: {},
            expectedAffectedEntries: 1,
            expectedFingerprint: 'obsolete',
          },
        }),
      ).rejects.toBeInstanceOf(EntryWorkflowConflictError);
      await expect(
        saveEventWorkflow(db, s.ctx, s.event.id, renamed(), 't', 'r', {
          expectedRevisionId: s.revision,
          migration: {
            statusMapping: {},
            expectedAffectedEntries: 5,
            expectedFingerprint: 'obsolete',
          },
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
          migration: {
            statusMapping: {},
            expectedAffectedEntries: 1,
            expectedFingerprint: 'obsolete',
          },
        }),
      ).rejects.toBeInstanceOf(EntryWorkflowConflictError);
      const { rows } = await pool.query(
        'SELECT workflow_revision_id AS rev FROM entry WHERE event_id=$1',
        [s.event.id],
      );
      expect(rows[0].rev).toBe(s.revision);
    });
  });
  it('refuses activation without a confirmed migration, including adapter callers', async () => {
    await withEvent(async (s, db) => {
      await expect(
        saveEventWorkflow(db, s.ctx, s.event.id, renamed(), 't', 'r'),
      ).rejects.toMatchObject({ details: ['migration_precondition_required'] });
    });
  });
  it('rejects same-count status changes and entry replacements after preview', async () => {
    await withEvent(async (s, db, pool) => {
      const id = await s.addEntry('ok-1');
      const plan = (await previewWorkflowMigration(
        db,
        s.ctx,
        s.event.id,
        renamed(),
        s.revision,
      ))!;
      await pool.query(
        "UPDATE entry SET acceptance_status='pending' WHERE id=$1",
        [id],
      );
      await expect(
        saveEventWorkflow(db, s.ctx, s.event.id, renamed(), 't', 'r', {
          expectedRevisionId: s.revision,
          migration: {
            statusMapping: {},
            expectedAffectedEntries: 1,
            expectedFingerprint: plan.fingerprint,
          },
        }),
      ).rejects.toMatchObject({ details: ['migration_plan_changed'] });
      const next = (await previewWorkflowMigration(
        db,
        s.ctx,
        s.event.id,
        renamed(),
        s.revision,
      ))!;
      await pool.query(
        "UPDATE entry SET deleted_at=now(), deletion_reason='test replacement' WHERE id=$1",
        [id],
      );
      await s.addEntry('pending');
      await expect(
        saveEventWorkflow(db, s.ctx, s.event.id, renamed(), 't', 'r', {
          expectedRevisionId: s.revision,
          migration: {
            statusMapping: {},
            expectedAffectedEntries: 1,
            expectedFingerprint: next.fingerprint,
          },
        }),
      ).rejects.toMatchObject({ details: ['migration_plan_changed'] });
    });
  });
  it('rejects a concurrent transition held on another connection before acquiring entry locks', async () => {
    await withEvent(async (s, db, pool) => {
      const id = await s.addEntry('ok-1');
      const plan = (await previewWorkflowMigration(
        db,
        s.ctx,
        s.event.id,
        renamed(),
        s.revision,
      ))!;
      const other = await pool.connect();
      try {
        await other.query('BEGIN');
        await other.query(
          "UPDATE entry SET acceptance_status='pending' WHERE id=$1",
          [id],
        );
        const blocker = (await other.query('SELECT pg_backend_pid() AS pid'))
          .rows[0].pid;
        const save = saveEventWorkflow(
          db,
          s.ctx,
          s.event.id,
          renamed(),
          't',
          'r',
          {
            expectedRevisionId: s.revision,
            migration: {
              statusMapping: {},
              expectedAffectedEntries: 1,
              expectedFingerprint: plan.fingerprint,
            },
          },
        );
        // Hold the status update until the migration is actually waiting for its lock.
        for (let n = 0; n < 200; n++) {
          const wait = await pool.query(
            'SELECT 1 FROM pg_stat_activity WHERE $1 = ANY(pg_blocking_pids(pid))',
            [blocker],
          );
          if (wait.rowCount) break;
          if (n === 199)
            throw new Error('Migration never waited on entry lock');
          await new Promise((resolve) => setTimeout(resolve, 10));
        }
        await other.query('COMMIT');
        await expect(save).rejects.toMatchObject({
          details: ['migration_plan_changed'],
        });
      } finally {
        await other.query('ROLLBACK');
        other.release();
      }
    });
  });
  it('isolates preview and activation across organizations with positive owner controls', async () => {
    await withEvent(async (a, db) =>
      withEvent(async (b, _db, pool) => {
        const id = await b.addEntry('ok-1');
        expect(
          await previewWorkflowMigration(
            db,
            a.ctx,
            b.event.id,
            renamed(),
            b.revision,
          ),
        ).toBeNull();
        expect(
          await saveEventWorkflow(db, a.ctx, b.event.id, renamed(), 't', 'r'),
        ).toBeNull();
        const plan = (await previewWorkflowMigration(
          db,
          b.ctx,
          b.event.id,
          renamed(),
          b.revision,
        ))!;
        const saved = await saveEventWorkflow(
          db,
          b.ctx,
          b.event.id,
          renamed(),
          't',
          'owner',
          {
            expectedRevisionId: b.revision,
            migration: {
              statusMapping: {},
              expectedAffectedEntries: 1,
              expectedFingerprint: plan.fingerprint,
            },
          },
        );
        const row = (
          await pool.query(
            'SELECT workflow_revision_id FROM entry WHERE id=$1',
            [id],
          )
        ).rows[0];
        expect(row.workflow_revision_id).toBe(saved!.id);
        expect(
          (
            await pool.query(
              'SELECT count(*)::int AS n FROM entry_audit_event WHERE organization_id=$1',
              [a.ctx.organizationId],
            )
          ).rows[0].n,
        ).toBe(0);
      }),
    );
  });
  it('applies chain mappings once, journaling the original statuses', async () => {
    await withEvent(async (s, db, pool) => {
      const a = await s.addEntry('ok-1');
      const b = await s.addEntry('withdrawn');
      const statusMapping = { 'ok-1': 'withdrawn', withdrawn: 'rejected' };
      const plan = (await previewWorkflowMigration(
        db,
        s.ctx,
        s.event.id,
        renamed(),
        s.revision,
        statusMapping,
      ))!;
      expect(plan.errors).toEqual([]);
      await saveEventWorkflow(
        db,
        s.ctx,
        s.event.id,
        renamed(),
        't',
        'mapping',
        {
          expectedRevisionId: s.revision,
          migration: {
            statusMapping,
            expectedAffectedEntries: 2,
            expectedFingerprint: plan.fingerprint,
          },
        },
      );
      const rows = (
        await pool.query(
          'SELECT id,acceptance_status FROM entry WHERE id=ANY($1)',
          [[a, b]],
        )
      ).rows;
      expect(rows.find((r) => r.id === a).acceptance_status).toBe('withdrawn');
      expect(rows.find((r) => r.id === b).acceptance_status).toBe('rejected');
      const audit = (
        await pool.query(
          'SELECT from_status,to_status FROM entry_audit_event WHERE entry_id=$1',
          [a],
        )
      ).rows;
      expect(audit).toEqual([{ from_status: 'ok-1', to_status: 'withdrawn' }]);
    });
  });
  it('rolls back revision, pointer, pins and journal if a late journal insert fails', async () => {
    await withEvent(async (s, db, pool) => {
      const id = await s.addEntry('ok-1');
      const plan = (await previewWorkflowMigration(
        db,
        s.ctx,
        s.event.id,
        renamed(),
        s.revision,
      ))!;
      // A late DB failure after the new revision/current pointer have been written.
      const trigger =
        'fail_migration_' + crypto.randomUUID().replaceAll('-', '');
      await pool.query(`CREATE FUNCTION ${trigger}() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
        IF NEW.actor = '${trigger}' THEN RAISE EXCEPTION 'injected late journal failure'; END IF;
        RETURN NEW; END $$`);
      await pool.query(
        `CREATE TRIGGER ${trigger} BEFORE INSERT ON entry_audit_event FOR EACH ROW EXECUTE FUNCTION ${trigger}()`,
      );
      try {
        await expect(
          saveEventWorkflow(
            db,
            s.ctx,
            s.event.id,
            renamed(),
            trigger,
            'rollback',
            {
              expectedRevisionId: s.revision,
              migration: {
                statusMapping: {},
                expectedAffectedEntries: 1,
                expectedFingerprint: plan.fingerprint,
              },
            },
          ),
        ).rejects.toMatchObject({
          cause: { message: 'injected late journal failure' },
        });
        expect(
          (
            await pool.query(
              'SELECT workflow_revision_id FROM entry WHERE id=$1',
              [id],
            )
          ).rows[0].workflow_revision_id,
        ).toBe(s.revision);
        expect(
          (
            await pool.query(
              'SELECT workflow_revision_id FROM entry_workflow_current WHERE event_id=$1',
              [s.event.id],
            )
          ).rows[0].workflow_revision_id,
        ).toBe(s.revision);
        expect(
          (
            await pool.query(
              'SELECT count(*)::int AS n FROM entry_workflow_revision WHERE event_id=$1',
              [s.event.id],
            )
          ).rows[0].n,
        ).toBe(2);
        expect(
          (
            await pool.query(
              'SELECT count(*)::int AS n FROM entry_audit_event WHERE entry_id=$1',
              [id],
            )
          ).rows[0].n,
        ).toBe(0);
      } finally {
        await pool.query(`DROP TRIGGER ${trigger} ON entry_audit_event`);
        await pool.query(`DROP FUNCTION ${trigger}()`);
      }
    });
  });
});

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { defaultEntryWorkflow, normalizeEntryWorkflow } from '@nennbox/core';
import {
  labelMigrationFixture,
  labelMigrationSql,
} from './workflow-label-migration-fixture.js';

const url = process.env.NENNBOX_TEST_DATABASE_URL;

describe.skipIf(!url)('standard workflow label upgrade', () => {
  let f: Awaited<ReturnType<typeof labelMigrationFixture>>;
  type Seed = Awaited<ReturnType<typeof f.seed>>;
  const cases: { seed: Seed; before: Record<string, unknown>; kind: string }[] =
    [];
  let inherited: Seed;
  let inheritedBefore: Record<string, unknown>;
  let oldAudit: Record<string, unknown>;
  let deletedId: string;
  let olderPinnedId: string;

  beforeAll(async () => {
    f = await labelMigrationFixture(url!);
    for (const kind of [
      'standard',
      'partial',
      'individual',
      'edges',
      'normalized',
      'application',
    ]) {
      const seed = await f.seed(`label-${kind}`);
      let before = await f.current(seed.org.id, seed.event.id);
      if (kind !== 'standard') {
        let workflow = structuredClone(before.workflow);
        if (kind === 'partial') workflow.statuses[0].labels.de = 'Offen';
        if (kind === 'individual') workflow.statuses[1].labels.de = 'Bestätigt';
        if (kind === 'edges') workflow.transitions[0].reasonRequired = true;
        if (kind === 'normalized') workflow = normalizeEntryWorkflow(workflow);
        if (kind === 'application') {
          workflow = normalizeEntryWorkflow(
            structuredClone(defaultEntryWorkflow),
          );
          workflow.statuses.find(
            (s: { key: string }) => s.key === 'accepted',
          ).labels.de = 'Angenommen';
        }
        before = (
          await f.pool.query(
            `INSERT INTO entry_workflow_revision(organization_id,event_id,version,workflow,actor,reason)
          VALUES($1,$2,2,$3,'test','customization') RETURNING *`,
            [seed.org.id, seed.event.id, JSON.stringify(workflow)],
          )
        ).rows[0];
        await f.pool.query(
          'UPDATE entry_workflow_current SET workflow_revision_id=$1 WHERE event_id=$2',
          [before.id, seed.event.id],
        );
        await f.pool.query(
          'UPDATE entry SET workflow_revision_id=$1 WHERE id=$2',
          [before.id, seed.entry.id],
        );
      }
      if (kind === 'standard')
        await f.pool.query(
          "UPDATE entry SET acceptance_status='accepted' WHERE id=$1",
          [seed.entry.id],
        );
      cases.push({ seed, before, kind });
    }
    const a = cases[0]!;
    oldAudit = (
      await f.pool.query(
        `INSERT INTO entry_audit_event(organization_id,entry_id,transition,from_status,to_status,actor,reason)
      VALUES($1,$2,'acceptance','pending','accepted','test','historical') RETURNING *`,
        [a.seed.org.id, a.seed.entry.id],
      )
    ).rows[0];
    // Additional entries reuse fixture relations, but never share admission numbers.
    const add = async (revision: string, deleted: boolean) =>
      (
        await f.pool.query(
          `INSERT INTO entry(organization_id,event_id,class_id,registration_group_id,driver_person_id,vehicle_id,orga_code,workflow_revision_id,deleted_at,deletion_reason)
      VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING id`,
          [
            a.seed.org.id,
            a.seed.event.id,
            a.seed.klass.id,
            a.seed.group.id,
            a.seed.person.id,
            a.seed.vehicle.id,
            crypto.randomUUID(),
            revision,
            deleted ? new Date() : null,
            deleted ? 'test' : null,
          ],
        )
      ).rows[0].id as string;
    deletedId = await add(a.before.id as string, true);
    const historicalRevision = (
      await f.pool.query(
        `INSERT INTO entry_workflow_revision(organization_id,event_id,version,workflow,actor,reason)
      VALUES($1,$2,3,$3,'test','historical pin') RETURNING id`,
        [a.seed.org.id, a.seed.event.id, JSON.stringify(a.before.workflow)],
      )
    ).rows[0].id;
    olderPinnedId = await add(historicalRevision, false);
    inherited = await f.seed('label-inherited');
    inheritedBefore = await f.current(inherited.org.id, null);
    await f.pool.query('DELETE FROM entry_workflow_current WHERE event_id=$1', [
      inherited.event.id,
    ]);
    await f.pool.query('UPDATE entry SET workflow_revision_id=$1 WHERE id=$2', [
      inheritedBefore.id,
      inherited.entry.id,
    ]);
    await f.upgrade();
  }, 60_000);

  afterAll(async () => {
    if (f) await f.cleanup();
  });

  it('repins legacy organization-default entries when their event still inherits that default', async () => {
    const current = await f.current(inherited.org.id, null);
    expect(current.id).not.toBe(inheritedBefore.id);
    const entry = (
      await f.pool.query(
        'SELECT workflow_revision_id,acceptance_status FROM entry WHERE id=$1',
        [inherited.entry.id],
      )
    ).rows[0];
    expect(entry.workflow_revision_id).toBe(current.id);
    expect(entry.acceptance_status).toBe('pending');
    expect(
      (
        await f.pool.query(
          "SELECT workflow_revision_id FROM entry_audit_event WHERE entry_id=$1 AND actor='migration:0066'",
          [inherited.entry.id],
        )
      ).rows,
    ).toEqual([{ workflow_revision_id: inheritedBefore.id }]);
  });

  it.each(['standard', 'normalized', 'application'])(
    'upgrades the unchanged %s default via a new revision',
    async (kind) => {
      const { seed, before } = cases.find((c) => c.kind === kind)!;
      const current = await f.current(seed.org.id, seed.event.id);
      expect(current.id).not.toBe(before.id);
      expect(current.version).toBeGreaterThan(before.version as number);
      const expected = structuredClone(
        before.workflow,
      ) as typeof defaultEntryWorkflow;
      const accepted = expected.statuses.find((s) => s.key === 'accepted')!;
      (accepted.labels as { de: string }).de = 'Zugelassen';
      expect(current.workflow).toEqual(expected);
      const org = await f.current(seed.org.id, null);
      expect(
        org.workflow.statuses.find((s: { key: string }) => s.key === 'accepted')
          .labels.de,
      ).toBe('Zugelassen');
      const entry = (
        await f.pool.query('SELECT * FROM entry WHERE id=$1', [seed.entry.id])
      ).rows[0];
      expect(entry.workflow_revision_id).toBe(current.id);
      const status = kind === 'standard' ? 'accepted' : 'pending';
      expect(entry.acceptance_status).toBe(status);
      expect(entry.acceptance_category).toBe(status);
      expect(entry.revision).toBe(seed.entry.revision + 1);
      expect(
        (
          await f.pool.query(
            'SELECT * FROM entry_workflow_audit WHERE workflow_revision_id=$1',
            [current.id],
          )
        ).rows,
      ).toHaveLength(1);
      const audit = (
        await f.pool.query(
          "SELECT * FROM entry_audit_event WHERE entry_id=$1 AND actor='migration:0066'",
          [seed.entry.id],
        )
      ).rows;
      expect(audit).toHaveLength(1);
      expect(audit[0]).toMatchObject({
        workflow_revision_id: before.id,
        from_status: status,
        to_status: status,
      });
      expect(
        (
          await f.pool.query(
            'SELECT * FROM entry_workflow_revision WHERE id=$1',
            [before.id],
          )
        ).rows[0],
      ).toEqual(before);
    },
  );

  it.each(['partial', 'individual', 'edges'])(
    'preserves the entire %s customization and its pins',
    async (kind) => {
      const { seed, before } = cases.find((c) => c.kind === kind)!;
      expect(await f.current(seed.org.id, seed.event.id)).toEqual(before);
      expect(
        (
          await f.pool.query(
            'SELECT workflow_revision_id FROM entry WHERE id=$1',
            [seed.entry.id],
          )
        ).rows[0].workflow_revision_id,
      ).toBe(before.id);
      expect(
        (
          await f.pool.query(
            "SELECT id FROM entry_audit_event WHERE entry_id=$1 AND actor='migration:0066'",
            [seed.entry.id],
          )
        ).rows,
      ).toEqual([]);
    },
  );

  it('preserves historical audits, deleted entries and independently pinned revisions', async () => {
    expect(
      (
        await f.pool.query('SELECT * FROM entry_audit_event WHERE id=$1', [
          oldAudit.id,
        ])
      ).rows[0],
    ).toEqual(oldAudit);
    const { before } = cases[0]!;
    expect(
      (
        await f.pool.query(
          'SELECT workflow_revision_id FROM entry WHERE id=$1',
          [deletedId],
        )
      ).rows[0].workflow_revision_id,
    ).toBe(before.id);
    const older = (
      await f.pool.query('SELECT workflow_revision_id FROM entry WHERE id=$1', [
        olderPinnedId,
      ])
    ).rows[0];
    expect(older.workflow_revision_id).not.toBe(
      (await f.current(cases[0]!.seed.org.id, cases[0]!.seed.event.id)).id,
    );
    expect(
      (
        await f.pool.query(
          "SELECT id FROM entry_audit_event WHERE entry_id=$1 AND actor='migration:0066'",
          [olderPinnedId],
        )
      ).rows,
    ).toEqual([]);
  });

  it('initializes new organizations and copied event workflows with Zugelassen', async () => {
    const seed = await f.seed('label-new-org');
    for (const event of [null, seed.event.id]) {
      const current = await f.current(seed.org.id, event);
      expect(current.version).toBe(1);
      expect(
        current.workflow.statuses.find(
          (s: { key: string }) => s.key === 'accepted',
        ).labels.de,
      ).toBe('Zugelassen');
    }
  });

  it('is repeatable through both the migration journal and the raw data SQL', async () => {
    const snapshot = async () =>
      (
        await f.pool.query(`
      SELECT * FROM (SELECT 'revisions' AS kind, to_jsonb(r) AS value FROM entry_workflow_revision r
      UNION ALL SELECT 'currents', to_jsonb(c) FROM entry_workflow_current c
      UNION ALL SELECT 'workflow-audits', to_jsonb(a) FROM entry_workflow_audit a
      UNION ALL SELECT 'entry-audits', to_jsonb(a) FROM entry_audit_event a
      UNION ALL SELECT 'entries', to_jsonb(e) FROM entry e) snapshot
      ORDER BY kind, value::text
    `)
      ).rows;
    const before = await snapshot();
    await f.upgrade();
    expect(await snapshot()).toEqual(before);
    await f.pool.query(labelMigrationSql);
    expect(await snapshot()).toEqual(before);
  });
});

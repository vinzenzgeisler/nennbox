import { describe, expect, it } from 'vitest';
import { transitionEntry } from '@nennbox/core';
import { createDatabase } from './database-service.js';
import { seedPaths, pathWorkflow } from './entry-status-path-fixture.js';
import { createEntryRepository } from './entry-repository.js';
import { createEntryWorkflowRepository } from './entry-workflow.js';

const url = process.env.NENNBOX_TEST_DATABASE_URL;
describe.skipIf(!url)('workflow status notification templates', () => {
  it.each([
    { template: 'accepted', notify: false, expected: 'accepted' },
    { template: 'rejected', notify: false, expected: 'rejected' },
    { template: 'accepted', notify: true, expected: 'accepted' },
    { template: 'rejected', notify: true, expected: 'rejected' },
    { template: undefined, notify: true, expected: 'status-change' },
    { template: undefined, notify: false, expected: 'accepted' },
  ] as const)(
    'queues exactly one $expected mail for template=$template and edge notify=$notify',
    async ({ template, notify, expected }) => {
      const { db, pool } = await createDatabase(url!);
      const a = await seedPaths(db, pool, 'status-template', { max: null });
      try {
        await pool.query(
          "UPDATE person SET email='status@example.test' WHERE id=$1",
          [a.person.id],
        );
        const source = pathWorkflow();
        const workflow = {
          ...source,
          statuses: source.statuses.map((status) =>
            status.id === 'ok-1' && template
              ? { ...status, notificationTemplate: template }
              : status,
          ),
          transitions: source.transitions.map((edge) =>
            edge.from === 'pending' && edge.to === 'ok-1'
              ? { ...edge, notify }
              : edge,
          ),
        };
        await pool.query(
          'UPDATE entry_workflow_revision SET workflow=$1 WHERE id=$2',
          [JSON.stringify(workflow), a.revision],
        );
        const id = await a.addEntry('pending');
        const deps = {
          entries: createEntryRepository(db),
          workflows: createEntryWorkflowRepository(db),
        };
        expect(
          await transitionEntry(
            a.ctx,
            id,
            'acceptance',
            'ok-1',
            'office',
            'reviewed',
            deps,
          ),
        ).not.toBeNull();
        const mails = async () =>
          (
            await pool.query(
              'SELECT template_key,recipient FROM email_outbox WHERE organization_id=$1',
              [a.org.id],
            )
          ).rows;
        expect(await mails()).toEqual([
          { template_key: expected, recipient: 'status@example.test' },
        ]);
        // A stale retry cannot queue either the edge mail or a second template mail.
        expect(
          await deps.entries.transition(
            a.ctx,
            id,
            'acceptance',
            'pending',
            'ok-1',
            'office',
            'retry',
            {
              workflowRevisionId: a.revision,
              statusCategory: 'accepted',
              notification: {
                ...(template ? { templateKey: template } : {}),
                statusKey: 'ok-1',
                statusLabelDe: 'ok-1',
                statusLabelEn: 'ok-1',
              },
            },
          ),
        ).toBeNull();
        expect(await mails()).toHaveLength(1);
      } finally {
        await a.cleanup();
        await pool.end();
      }
    },
  );
});

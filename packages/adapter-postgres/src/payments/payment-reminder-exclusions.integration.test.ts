import { beforeAll, describe, expect, it } from 'vitest';
import { createDatabase, migrate } from '../database-service.js';
import { workbasketSeed } from '../workbasket-test-fixture.js';
import { resolveMessageRecipients } from '../messaging-recipients.js';
import { invoices } from '../schema/billing.js';

const url = process.env.NENNBOX_TEST_DATABASE_URL;
describe.skipIf(!url)('open payment reminder recipient exclusions', () => {
  beforeAll(async () => {
    await migrate(url!);
  });
  it.each(['rejected', 'withdrawn', 'waitlisted', 'pending'] as const)(
    'excludes terminal and waiting entries, but keeps pending (%s)',
    async (category) => {
      const { db, pool } = await createDatabase(url!);
      const seed = workbasketSeed(db);
      try {
        const a = await seed('reminder');
        await pool.query(
          'UPDATE registration_group SET contact_email=$1 WHERE id=$2',
          ['office@example.test', a.group.id],
        );
        await db.insert(invoices).values({
          organizationId: a.org.id,
          eventId: a.event.id,
          registrationGroupId: a.group.id,
          totalCents: 2500,
          currency: 'EUR',
          paymentReference: crypto.randomUUID(),
        });
        // Use the entry's pinned workflow categories, including custom status IDs.
        const workflow = {
          version: 1,
          statuses: [
            {
              key: 'custom-state',
              labels: { de: 'Eigener Status', en: 'Custom' },
              color: '#64748b',
              category,
            },
          ],
          transitions: [],
        };
        const revision = (
          await pool.query(
            "INSERT INTO entry_workflow_revision(organization_id,event_id,version,workflow,actor,reason) VALUES($1,$2,2,$3,'test','custom') RETURNING id",
            [a.org.id, a.event.id, JSON.stringify(workflow)],
          )
        ).rows[0]!;
        await pool.query(
          'UPDATE entry SET workflow_revision_id=$1,acceptance_status=$2 WHERE id=$3',
          [revision.id, 'custom-state', a.entry.id],
        );
        const resolved = await resolveMessageRecipients(db, a.ctx, a.event.id, {
          classIds: [],
          statuses: [],
          entryStatusIds: [],
          payment: 'open',
          entryIds: [],
          additionalAddresses: [],
        });
        expect(resolved?.count).toBe(category === 'pending' ? 1 : 0);
      } finally {
        await seed.cleanup();
        await pool.end();
      }
    },
  );
});

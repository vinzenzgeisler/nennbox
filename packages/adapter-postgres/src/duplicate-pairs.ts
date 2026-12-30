import { and, eq, inArray, isNull, sql } from 'drizzle-orm';
import { duplicatePairKey, type DuplicatePairRepository } from '@nennbox/core';
import type { Database } from './database.js';
import { withOrganizationTransaction } from './guards/organization-transaction.js';
import { entries } from './schema/entries.js';
import { entryNotes } from './schema/entry-admin.js';
import { dismissedDuplicatePairs } from './schema/duplicate-pairs.js';
export function createDuplicatePairRepository(
  db: Database,
): DuplicatePairRepository {
  return {
    async dismiss(ctx, eventId, left, right, actor) {
      if (!ctx.permissions.has('entry:inspect') || left === right) return false;
      const [leftEntryId, rightEntryId] = duplicatePairKey(left, right).split(
        ':',
      ) as [string, string];
      return withOrganizationTransaction(db, ctx, async (tx) => {
        const pair = await tx
          .select({ id: entries.id })
          .from(entries)
          .where(
            and(
              eq(entries.organizationId, ctx.organizationId),
              eq(entries.eventId, eventId),
              inArray(entries.id, [leftEntryId, rightEntryId]),
              isNull(entries.deletedAt),
            ),
          )
          .orderBy(entries.id)
          .for('update');
        if (pair.length !== 2) return false;
        const inserted = await tx
          .insert(dismissedDuplicatePairs)
          .values({
            organizationId: ctx.organizationId,
            eventId,
            leftEntryId,
            rightEntryId,
            actor,
          })
          .onConflictDoNothing()
          .returning();
        if (inserted.length)
          await tx.insert(entryNotes).values(
            pair.map(({ id }) => ({
              organizationId: ctx.organizationId,
              entryId: id,
              visibility: 'internal',
              actor,
              body:
                'Beide behalten (keine Doppelnennung) · ' +
                (id === leftEntryId ? rightEntryId : leftEntryId),
            })),
          );
        return true;
      });
    },
    async messageCounts(ctx, eventId, ids) {
      if (!ids.length) return {};
      const result = await db.execute(
        sql`SELECT e.id AS entry_id,count(*)::int AS count FROM email_outbox r JOIN entry e ON e.registration_group_id=r.registration_group_id AND e.organization_id=r.organization_id AND e.event_id=r.event_id WHERE e.organization_id=${ctx.organizationId} AND e.event_id=${eventId} AND e.id IN (${sql.join(
          ids.map((id) => sql`${id}`),
          sql`, `,
        )}) GROUP BY e.id`,
      );
      return Object.fromEntries(
        result.rows.map((row) => [String(row.entry_id), Number(row.count)]),
      );
    },
  };
}

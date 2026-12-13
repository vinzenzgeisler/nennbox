import { and, eq, inArray, asc } from 'drizzle-orm';
import {
  changeRightKeys,
  type ChangeRightKey,
  type Entry,
  type RequestContext,
} from '@nennbox/core';
import type { Database } from './database.js';
import { entryChangeRequests as changes } from './schema/entry-change.js';

/** One batched query for the current page; no values or unscoped requests. */
export async function attachPendingChangeSummary(
  db: Database,
  ctx: RequestContext,
  enabled: boolean,
  items: Entry[],
): Promise<Entry[]> {
  if (!enabled || !items.length) return items;
  const rows = await db
    .select({
      entryId: changes.entryId,
      eventId: changes.eventId,
      fieldKey: changes.fieldKey,
      requestedAt: changes.requestedAt,
    })
    .from(changes)
    .where(
      and(
        eq(changes.organizationId, ctx.organizationId),
        eq(changes.status, 'pending'),
        inArray(
          changes.entryId,
          items.map((item) => item.id),
        ),
        inArray(changes.eventId, [
          ...new Set(items.map((item) => item.eventId)),
        ]),
      ),
    )
    .orderBy(asc(changes.requestedAt), asc(changes.fieldKey));
  return items.map((item) => ({
    ...item,
    pendingChangeSummary: rows
      .filter(
        (row) =>
          row.entryId === item.id &&
          row.eventId === item.eventId &&
          changeRightKeys.includes(row.fieldKey as ChangeRightKey),
      )
      .map((row) => ({
        fieldKey: row.fieldKey as ChangeRightKey,
        requestedAt: row.requestedAt.toISOString(),
      })),
  }));
}

import { duplicatePairKey, type RequestContext } from '@nennbox/core';
import { sql } from 'drizzle-orm';
import type { Database } from './database.js';
import type { entries } from './schema/entries.js';
type StarterRow = {
  id: string;
  event_id: string;
  driver_person_id: string;
  assigned_start_number: string | null;
};
export async function relatedStarterProjection(
  db: Pick<Database, 'execute'>,
  ctx: RequestContext,
  eventIds: readonly string[],
  raw: unknown,
) {
  const groups = new Map<string, StarterRow[]>();
  for (const row of raw as StarterRow[]) {
    const key = row.event_id + ':' + row.driver_person_id;
    const group = groups.get(key) ?? [];
    group.push(row);
    groups.set(key, group);
  }
  const result = await db.execute(
    sql`SELECT left_entry_id,right_entry_id FROM dismissed_duplicate_pair WHERE organization_id=${ctx.organizationId} AND event_id IN (${sql.join(
      eventIds.map((id) => sql`${id}`),
      sql`, `,
    )})`,
  );
  const dismissed = new Set(
    result.rows.map((pair) =>
      duplicatePairKey(String(pair.left_entry_id), String(pair.right_entry_id)),
    ),
  );
  return (row: typeof entries.$inferSelect) => {
    const candidates = (
      groups.get(row.eventId + ':' + row.driverPersonId) ?? []
    ).filter((other) => other.id !== row.id);
    const relatedEntries = candidates
      .filter((other) => !dismissed.has(duplicatePairKey(row.id, other.id)))
      .sort((a, b) => a.id.localeCompare(b.id))
      .map((other) => ({
        entryId: other.id,
        startNumber: other.assigned_start_number,
      }));
    return {
      relatedEntries,
      doubleStarter:
        relatedEntries.length > 0 ||
        (Boolean(row.statusHints?.double_starter) && candidates.length === 0),
    };
  };
}

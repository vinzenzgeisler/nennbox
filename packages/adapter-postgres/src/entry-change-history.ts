import { and, eq, inArray } from 'drizzle-orm';
import type { RequestContext } from '@nennbox/core';
import type { Database } from './database.js';
import { entryChangeRequests } from './schema/entry-change.js';

/**
 * Requests and their decisions as history rows: field and outcome only, never the values, so
 * health data stays out of the history.
 */
export async function loadChangeRequestHistory(
  db: Pick<Database, 'select'>,
  ctx: RequestContext,
  entryIds: string[],
) {
  const rows = await db
    .select()
    .from(entryChangeRequests)
    .where(
      and(
        eq(entryChangeRequests.organizationId, ctx.organizationId),
        inArray(entryChangeRequests.entryId, entryIds),
      ),
    );
  return rows.flatMap((row) => {
    const base = { entryId: row.entryId, kind: 'entry' as const, detail: '' };
    return [
      {
        ...base,
        id: `${row.id}:requested`,
        label: `change_requested: ${row.fieldKey}`,
        actor: row.requestedBy,
        occurredAt: row.requestedAt,
      },
      ...(row.decidedAt && row.status !== 'pending'
        ? [
            {
              ...base,
              id: `${row.id}:${row.status}`,
              label: `change_${row.status}: ${row.fieldKey}`,
              actor: row.decidedBy ?? 'System',
              occurredAt: row.decidedAt,
              detail: row.decisionReason ?? '',
            },
          ]
        : []),
    ];
  });
}

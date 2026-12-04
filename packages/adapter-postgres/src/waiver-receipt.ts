import { and, eq, sql } from 'drizzle-orm';
import type { RequestContext } from '@nennbox/core';
import type { Database } from './database.js';
import { entries } from './schema/entries.js';
import { events } from './schema/organization.js';
import {
  entryStatusDimensionValues,
  entryStatusDimensionAudit,
} from './schema/status.js';

/** The existing waiver dimension is the sole source of receipt state. */
export const waiverReceivedPredicate = (received: boolean) => sql`exists (
  select 1 from entry_status_dimension_value w
  where w.organization_id = ${entries.organizationId} and w.entry_id = ${entries.id}
    and w.event_id = ${entries.eventId} and w.dimension = 'waiver'
    and w.value in ('f_signed', 'bf_signed')
) = ${received}`;

/** Paper receipt corrects the canonical dimension, with the same permission and audit as inspection. */
export async function markWaiverReceipt(
  db: Database,
  ctx: RequestContext,
  eventId: string,
  entryId: string,
  received: boolean,
): Promise<boolean> {
  if (!ctx.permissions.has('entry:inspect')) throw new Error('Forbidden');
  return db.transaction(async (tx) => {
    // Match the dimension/config workflow lock order (event, then entry).
    const [event] = await tx
      .select({ id: events.id })
      .from(events)
      .where(
        and(
          eq(events.organizationId, ctx.organizationId),
          eq(events.id, eventId),
        ),
      )
      .for('update');
    if (!event) return false;
    const [entry] = await tx
      .select({ id: entries.id })
      .from(entries)
      .where(
        and(
          eq(entries.organizationId, ctx.organizationId),
          eq(entries.eventId, eventId),
          eq(entries.id, entryId),
          sql`${entries.deletedAt} is null`,
        ),
      )
      .for('update');
    if (!entry) return false;
    const where = and(
      eq(entryStatusDimensionValues.organizationId, ctx.organizationId),
      eq(entryStatusDimensionValues.entryId, entryId),
      eq(entryStatusDimensionValues.dimension, 'waiver'),
    );
    const [current] = await tx
      .select({ value: entryStatusDimensionValues.value })
      .from(entryStatusDimensionValues)
      .where(where);
    const from = current?.value ?? 'f_pending';
    // Do not lose the existing passenger-signed state on an idempotent receipt.
    if (received === ['f_signed', 'bf_signed'].includes(from)) return true;
    const to = received ? 'f_signed' : 'f_pending';
    await tx
      .insert(entryStatusDimensionValues)
      .values({
        organizationId: ctx.organizationId,
        eventId,
        entryId,
        dimension: 'waiver',
        value: to,
        updatedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: [
          entryStatusDimensionValues.organizationId,
          entryStatusDimensionValues.entryId,
          entryStatusDimensionValues.dimension,
        ],
        set: { value: to, updatedAt: new Date() },
      });
    await tx
      .update(entries)
      .set({ revision: sql`${entries.revision} + 1` })
      .where(
        and(
          eq(entries.organizationId, ctx.organizationId),
          eq(entries.id, entryId),
        ),
      );
    await tx.insert(entryStatusDimensionAudit).values({
      organizationId: ctx.organizationId,
      eventId,
      entryId,
      dimension: 'waiver',
      fromValue: from,
      toValue: to,
      actor: ctx.subject
        ? `${ctx.subject.issuer}#${ctx.subject.subject}`
        : 'community',
      reason: received
        ? 'Paper waiver received'
        : 'Paper waiver receipt corrected',
    });
    return true;
  });
}

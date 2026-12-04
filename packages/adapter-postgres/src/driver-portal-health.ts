import { and, eq, inArray, isNull, sql } from 'drizzle-orm';
import { healthChangeKeys, type RequestContext } from '@nennbox/core';
import type { Database } from './database.js';
import { entryChangeRequests } from './schema/entry-change.js';
import { entries, registrationGroups } from './schema/entries.js';
import { entryDataAuditEvents } from './schema/entry-audit.js';
import type { createDriverPortalAccess } from './driver-portal-access.js';

const actor = 'driver-portal';

export function createDriverPortalHealth(
  db: Database,
  ownsEntry: ReturnType<typeof createDriverPortalAccess>['ownsEntry'],
  session: ReturnType<typeof createDriverPortalAccess>['healthErasureSession'],
) {
  return {
    /** Reload-safe erasure targets only; never returns the ordinary entry projection. */
    async healthErasureView(ctx: RequestContext, token: string) {
      const access = await session(ctx, token);
      if (!access) return null;
      const targets = await db
        .select({ id: entries.id })
        .from(entries)
        .where(
          and(
            eq(entries.organizationId, ctx.organizationId),
            eq(entries.eventId, access.eventId),
            eq(entries.registrationGroupId, access.groupId),
            isNull(entries.deletedAt),
          ),
        );
      return targets.length
        ? { healthErasureOnly: true as const, entries: targets }
        : null;
    },
    /**
     * Deletes the health data of the registration (blood group, emergency contact) and every
     * trace of its values in the data history and in open change requests.
     */
    async deleteHealthData(
      ctx: RequestContext,
      token: string,
      entryId: string,
    ) {
      const entry = await ownsEntry(ctx, token, entryId);
      if (!entry) return false;
      await db.transaction(async (tx) => {
        const [group] = await tx
          .select()
          .from(registrationGroups)
          .where(
            and(
              eq(registrationGroups.organizationId, ctx.organizationId),
              eq(registrationGroups.id, entry.groupId),
            ),
          )
          .for('update')
          .limit(1);
        if (!group) return;
        const mates = await tx
          .select({ id: entries.id })
          .from(entries)
          .where(
            and(
              eq(entries.organizationId, ctx.organizationId),
              eq(entries.registrationGroupId, entry.groupId),
            ),
          );
        const ids = mates.map((mate) => mate.id);
        const had: Record<string, { from: string; to: null }> = {};
        if (group.bloodGroup) had.bloodGroup = { from: '[gelöscht]', to: null };
        if (group.emergencyContactName)
          had.emergencyContactName = { from: '[gelöscht]', to: null };
        if (group.emergencyContactPhone)
          had.emergencyContactPhone = { from: '[gelöscht]', to: null };
        await tx
          .update(registrationGroups)
          .set({
            bloodGroup: null,
            emergencyContactName: null,
            emergencyContactPhone: null,
          })
          .where(
            and(
              eq(registrationGroups.organizationId, ctx.organizationId),
              eq(registrationGroups.id, entry.groupId),
            ),
          );
        await tx.execute(
          sql`update entry_data_audit_event set changes = changes - 'bloodGroup' - 'emergencyContactName' - 'emergencyContactPhone' where organization_id = ${ctx.organizationId} and entry_id in (${sql.join(
            ids.map((id) => sql`${id}`),
            sql`, `,
          )})`,
        );
        // Remove values from older decision mails too, including already delivered outbox rows.
        await tx.execute(sql`update email_outbox set variables = variables ||
          '{"oldValue":"–","newValue":"–","reason":""}'::jsonb
          where organization_id = ${ctx.organizationId} and idempotency_key in (
            select 'change-request-decided:' || id::text from entry_change_request
            where organization_id = ${ctx.organizationId}
              and entry_id in (${sql.join(
                ids.map((id) => sql`${id}`),
                sql`, `,
              )})
              and field_key in ('bloodGroup', 'emergencyContact'))`);
        // Record which pending requests the erasure withdraws, even when no
        // stored value existed, so the withdrawal leaves an audit trace.
        const pending = await tx
          .select({
            entryId: entryChangeRequests.entryId,
            fieldKey: entryChangeRequests.fieldKey,
          })
          .from(entryChangeRequests)
          .where(
            and(
              eq(entryChangeRequests.organizationId, ctx.organizationId),
              inArray(entryChangeRequests.entryId, ids),
              inArray(entryChangeRequests.fieldKey, [...healthChangeKeys]),
              eq(entryChangeRequests.status, 'pending'),
            ),
          );
        await tx
          .update(entryChangeRequests)
          .set({
            decisionReason: null,
            oldValue: null,
            newValue: null,
            status: sql`case when ${entryChangeRequests.status} = 'pending' then 'withdrawn' else ${entryChangeRequests.status} end`,
            decidedBy: sql`case when ${entryChangeRequests.status} = 'pending' then ${actor} else ${entryChangeRequests.decidedBy} end`,
            decidedAt: sql`case when ${entryChangeRequests.status} = 'pending' then now() else ${entryChangeRequests.decidedAt} end`,
          })
          .where(
            and(
              eq(entryChangeRequests.organizationId, ctx.organizationId),
              inArray(entryChangeRequests.entryId, ids),
              inArray(entryChangeRequests.fieldKey, [...healthChangeKeys]),
            ),
          );
        const events = ids
          .map((id) => ({
            organizationId: ctx.organizationId,
            entryId: id,
            subject: 'driver' as const,
            changes: {
              ...had,
              ...Object.fromEntries(
                pending
                  .filter((request) => request.entryId === id)
                  .map((request) => [
                    `changeRequest:${request.fieldKey}`,
                    { from: 'pending', to: 'withdrawn' },
                  ]),
              ),
            },
            actor,
          }))
          .filter((event) => Object.keys(event.changes).length > 0);
        if (events.length) await tx.insert(entryDataAuditEvents).values(events);
      });
      return true;
    },
  };
}

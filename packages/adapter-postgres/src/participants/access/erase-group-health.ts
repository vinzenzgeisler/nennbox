import { enableArchiveSystemOp } from '../../guards/archive-system-op.js';
import { prepareEventMemoryErasure } from '../memory/participant-memory-event-erasure.js';
import { and, eq, inArray, sql } from 'drizzle-orm';
import { healthChangeKeys } from '@nennbox/core';
import { entryChangeRequests } from '../../schema/entry-change.js';
import { entries, registrationGroups } from '../../schema/entries.js';
import { entryDataAuditEvents } from '../../schema/entry-audit.js';

import type { TransactionDatabase } from '../../database.js';

export async function eraseGroupHealthData(
  tx: TransactionDatabase,
  organizationId: string,
  groupId: string,
  actor = 'retention',
  options: { memoryPrepared?: boolean } = {},
) {
  const [group] = await tx
    .select()
    .from(registrationGroups)
    .where(
      and(
        eq(registrationGroups.organizationId, organizationId),
        eq(registrationGroups.id, groupId),
      ),
    )
    .limit(1);
  if (!group) return;
  // Event retention prepares every affected address once before its group loop.
  const reconcileMemory = options.memoryPrepared
    ? null
    : await prepareEventMemoryErasure(tx, organizationId, group.eventId);
  await tx.execute(
    sql`select id from registration_group where organization_id = ${organizationId} and id = ${groupId} for update`,
  );
  await reconcileMemory?.();
  await enableArchiveSystemOp(tx);
  const mates = await tx
    .select({ id: entries.id })
    .from(entries)
    .where(
      and(
        eq(entries.organizationId, organizationId),
        eq(entries.registrationGroupId, groupId),
      ),
    );
  const ids = mates.map((mate) => mate.id);
  if (!ids.length) {
    await tx
      .update(registrationGroups)
      .set({
        bloodGroup: null,
        emergencyContactName: null,
        emergencyContactPhone: null,
      })
      .where(
        and(
          eq(registrationGroups.organizationId, organizationId),
          eq(registrationGroups.id, groupId),
        ),
      );
    return;
  }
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
        eq(registrationGroups.organizationId, organizationId),
        eq(registrationGroups.id, groupId),
      ),
    );
  await tx.execute(
    sql`update entry_data_audit_event set changes = changes - 'bloodGroup' - 'emergencyContactName' - 'emergencyContactPhone' where organization_id = ${organizationId} and entry_id in (${sql.join(
      ids.map((id) => sql`${id}`),
      sql`, `,
    )})`,
  );
  // Remove values from older decision mails too, including already delivered outbox rows.
  await tx.execute(sql`update email_outbox set variables = variables ||
          '{"oldValue":"–","newValue":"–","reason":""}'::jsonb
          where organization_id = ${organizationId} and idempotency_key in (
            select 'change-request-decided:' || id::text from entry_change_request
            where organization_id = ${organizationId}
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
        eq(entryChangeRequests.organizationId, organizationId),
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
        eq(entryChangeRequests.organizationId, organizationId),
        inArray(entryChangeRequests.entryId, ids),
        inArray(entryChangeRequests.fieldKey, [...healthChangeKeys]),
      ),
    );
  const events = ids
    .map((id) => ({
      organizationId: organizationId,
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
}

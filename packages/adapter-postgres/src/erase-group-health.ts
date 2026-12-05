import { and, eq, inArray, sql } from 'drizzle-orm';
import { healthChangeKeys } from '@nennbox/core';
import { entryChangeRequests } from './schema/entry-change.js';
import { entries, registrationGroups } from './schema/entries.js';
import { entryDataAuditEvents } from './schema/entry-audit.js';

import type { TransactionDatabase } from './database.js';

export async function eraseGroupHealthData(
  tx: TransactionDatabase,
  organizationId: string,
  groupId: string,
  actor = 'retention',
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
    .for('update')
    .limit(1);
  if (!group) return;
  await tx.execute(sql`select set_config('app.event_maintenance', 'on', true)`);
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
  if (Object.keys(had).length)
    await tx.insert(entryDataAuditEvents).values(
      ids.map((id) => ({
        organizationId: organizationId,
        entryId: id,
        subject: 'driver',
        changes: had,
        actor,
      })),
    );
}

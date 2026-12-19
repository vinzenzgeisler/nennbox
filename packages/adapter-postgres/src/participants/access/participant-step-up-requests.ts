import { and, eq, sql } from 'drizzle-orm';
import type { Database } from '../../database.js';
import { registrationGroups } from '../../schema/entries.js';
import { driverPortalAuditEvents } from '../../schema/driver-portal.js';
import {
  PARTICIPANT_STEP_UP_GROUP_MAX_REQUESTS,
  PARTICIPANT_STEP_UP_GROUP_REQUEST_WINDOW,
} from './participant-access-token.js';

/** Hold the group lock through code creation and its request audit INSERT. */
export const allowGroupStepUpRequest = async (
  tx: Parameters<Parameters<Database['transaction']>[0]>[0],
  organizationId: string,
  groupId: string,
) => {
  // New sessions must not refill the owner's mail budget. Serialize all of
  // them on the group before taking any session lock, like security answers.
  const [group] = await tx
    .select({ id: registrationGroups.id })
    .from(registrationGroups)
    .where(
      and(
        eq(registrationGroups.organizationId, organizationId),
        eq(registrationGroups.id, groupId),
      ),
    )
    .for('no key update');
  if (!group) return false;
  const [recent] = await tx
    .select({ n: sql<number>`count(*)::int` })
    .from(driverPortalAuditEvents)
    .where(
      and(
        eq(driverPortalAuditEvents.organizationId, organizationId),
        eq(driverPortalAuditEvents.registrationGroupId, groupId),
        eq(driverPortalAuditEvents.action, 'step-up-request'),
        sql`${driverPortalAuditEvents.occurredAt} > now() - ${`${PARTICIPANT_STEP_UP_GROUP_REQUEST_WINDOW / 60_000} minutes`}::interval`,
      ),
    );
  return (recent?.n ?? 0) < PARTICIPANT_STEP_UP_GROUP_MAX_REQUESTS;
};

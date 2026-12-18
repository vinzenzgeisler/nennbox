import { resolveParticipantLocale } from '@nennbox/contracts';
import { and, eq, sql, type SQL } from 'drizzle-orm';
import {
  auditParticipantAccess,
  currentGroupContactEmail,
  mintParticipantMailLink,
  participantLinkVariables,
} from './participant-access-token.js';
import { enqueueMailOutbox } from './mail-outbox.js';
import { notificationLocale } from './participant-notification-mail.js';
import { registrationGroups, people } from './schema/entries.js';
import { events } from './schema/organization.js';
import type { Database } from './database.js';

type Tx = Parameters<Parameters<Database['transaction']>[0]>[0];

/**
 * The group's security question has just been locked hard (#291, review #306
 * N-P2-1): record it and tell the owner once. The audit event id keys the
 * outbox entry, so the notice cannot be queued twice for one lock. The mail
 * carries the owner's own personal link (to the current contact address
 * only), where "überall abmelden" is one click away.
 */
export async function notifyChallengeLocked(
  tx: Tx,
  args: {
    organizationId: string;
    eventId: string;
    groupId: string;
    sessionId: string;
  },
) {
  const lockId = await auditParticipantAccess(tx, {
    organizationId: args.organizationId,
    eventId: args.eventId,
    registrationGroupId: args.groupId,
    sessionId: args.sessionId,
    action: 'challenge-lock',
  });
  const [target] = await tx
    .select({
      firstName: people.firstName,
      eventName: events.name,
      locale: notificationLocale(
        registrationGroups.id,
        registrationGroups.organizationId,
      ),
    })
    .from(registrationGroups)
    .innerJoin(
      people,
      and(
        eq(people.organizationId, registrationGroups.organizationId),
        eq(people.id, registrationGroups.personId),
      ),
    )
    .innerJoin(
      events,
      and(
        eq(events.organizationId, registrationGroups.organizationId),
        eq(events.id, registrationGroups.eventId),
      ),
    )
    .where(
      and(
        eq(registrationGroups.organizationId, args.organizationId),
        eq(registrationGroups.id, args.groupId),
      ),
    )
    .limit(1);
  const recipient = await currentGroupContactEmail(
    tx,
    args.organizationId,
    args.eventId,
    args.groupId,
  );
  if (!target || !recipient) return;
  const minted = await mintParticipantMailLink(tx, {
    organizationId: args.organizationId,
    eventId: args.eventId,
    registrationGroupId: args.groupId,
    recipient,
  });
  await enqueueMailOutbox(
    tx as unknown as Database,
    args.organizationId,
    {
      eventId: args.eventId,
      registrationGroupId: args.groupId,
      templateKey: 'driver-portal-challenge-lock',
      templateVersion: 1,
      locale: resolveParticipantLocale(target.locale),
      recipient,
      idempotencyKey: `driver-portal-challenge-lock:${lockId}`,
      variables: {
        recipientName: target.firstName,
        eventName: target.eventName,
        ...participantLinkVariables(minted, 'portalUrl', '/'),
      },
    },
    tx,
  );
}

/** Wrong answers since the owner last proved the mailbox or answered right. */
export const failuresSinceReset = (
  organizationId: string,
  groupId: string | SQL,
) => sql<number>`(
  select count(*)::int from driver_portal_audit_event f
  where f.organization_id = ${organizationId} and f.registration_group_id = ${groupId}
    and f.action = 'challenge-fail'
    and f.occurred_at > coalesce((
      select max(r.occurred_at) from driver_portal_audit_event r
      where r.organization_id = f.organization_id and r.registration_group_id = f.registration_group_id
        and r.action in ('step-up-confirm','challenge-confirm')
    ), '-infinity'::timestamptz)
)`;

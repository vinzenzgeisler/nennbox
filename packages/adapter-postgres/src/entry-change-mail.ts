import { resolveParticipantLocale } from '@nennbox/contracts';
import { and, eq, sql } from 'drizzle-orm';
import {
  changeFieldLabels,
  healthChangeKeys,
  formatChangeValue,
  type ChangeRightKey,
  type ChangeValue,
} from '@nennbox/core';
import { enqueueMailOutbox, type MailOutboxExecutor } from './mail-outbox.js';
import {
  mintParticipantMailLink,
  participantLinkVariables,
} from './participant-access-token.js';
import { entries, people, registrationGroups } from './schema/entries.js';
import { events } from './schema/organization.js';
import { notificationLocale } from './participant-notification-mail.js';

/**
 * Tells the participant how the office decided on a change request. One mail per request
 * (idempotent), written in the registration's language; nothing is queued without an address.
 */
export async function queueChangeDecisionMail(
  tx: MailOutboxExecutor,
  organizationId: string,
  change: {
    id: string;
    entryId: string;
    fieldKey: ChangeRightKey;
    oldValue: ChangeValue | null;
    newValue: ChangeValue | null;
  },
  decision: { accepted: boolean; reason: string | null },
) {
  const [recipient] = await tx
    .select({
      groupId: registrationGroups.id,
      email: sql<
        string | null
      >`coalesce(${registrationGroups.contactEmail}, ${people.email})`,
      name: sql<string>`concat_ws(' ', ${people.firstName}, ${people.lastName})`,
      eventName: events.name,
      eventSlug: events.slug,
      eventId: events.id,
      locale: notificationLocale(
        registrationGroups.id,
        registrationGroups.organizationId,
      ),
    })
    .from(entries)
    .innerJoin(
      registrationGroups,
      and(
        eq(registrationGroups.organizationId, entries.organizationId),
        eq(registrationGroups.id, entries.registrationGroupId),
      ),
    )
    .innerJoin(
      people,
      and(
        eq(people.organizationId, entries.organizationId),
        eq(people.id, entries.driverPersonId),
      ),
    )
    .innerJoin(
      events,
      and(
        eq(events.organizationId, entries.organizationId),
        eq(events.id, entries.eventId),
      ),
    )
    .where(
      and(
        eq(entries.organizationId, organizationId),
        eq(entries.id, change.entryId),
      ),
    )
    .limit(1);
  if (!recipient?.email) return;
  const locale = resolveParticipantLocale(recipient.locale);
  const label = changeFieldLabels[change.fieldKey][locale === 'en' ? 'en' : 'de'];
  await enqueueMailOutbox(
    tx as never,
    organizationId,
    {
      eventId: recipient.eventId,
      registrationGroupId: recipient.groupId,
      templateKey: 'change-request-decided',
      templateVersion: 1,
      locale,
      recipient: recipient.email,
      idempotencyKey: `change-request-decided:${change.id}`,
      variables: {
        recipientName: recipient.name,
        eventName: recipient.eventName,
        ...participantLinkVariables(
          await mintParticipantMailLink(tx, {
            organizationId,
            eventId: recipient.eventId,
            registrationGroupId: recipient.groupId,
            recipient: recipient.email,
          }),
          'portalUrl',
          `/events/${encodeURIComponent(recipient.eventSlug)}/my-entry`,
        ),
        decision: decision.accepted
          ? locale === 'en'
            ? 'approved'
            : 'freigegeben'
          : locale === 'en'
            ? 'declined'
            : 'abgelehnt',
        fieldLabel: label,
        oldValue: healthChangeKeys.includes(change.fieldKey)
          ? '–'
          : formatChangeValue(change.fieldKey, change.oldValue),
        newValue: healthChangeKeys.includes(change.fieldKey)
          ? '–'
          : formatChangeValue(change.fieldKey, change.newValue),
        reason: healthChangeKeys.includes(change.fieldKey)
          ? ''
          : (decision.reason ?? ''),
      },
    },
    tx,
  );
}

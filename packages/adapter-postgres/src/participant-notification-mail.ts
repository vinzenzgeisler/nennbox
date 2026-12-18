import { resolveParticipantLocale } from '@nennbox/contracts';
import { loadParticipantNotificationTemplate } from './participant-notification-settings.js';
import {
  mintParticipantMailLink,
  participantLinkVariables,
} from './participant-access-token.js';
import { and, eq, sql, type SQLWrapper } from 'drizzle-orm';
import type { MailOutboxExecutor } from './mail-outbox.js';
import { entries, people, registrationGroups } from './schema/entries.js';
import { eventClasses, events } from './schema/organization.js';
import { invoices } from './schema/billing.js';
import { enqueueMailOutbox } from './mail-outbox.js';

/** Consent evidence records the submitted language, not the organizer's UI language. */
export const notificationLocale = (
  group: SQLWrapper,
  organization: SQLWrapper,
) =>
  sql<string>`coalesce((select g.language from registration_group g where g.organization_id = ${organization} and g.id = ${group}), (select c.language from consent_evidence c where c.organization_id = ${organization} and c.registration_group_id = ${group} order by c.accepted_at desc limit 1), (select o.locale from organization o where o.id = ${organization}), 'de')`;

type Notification = {
  templateKey:
    | 'accepted'
    | 'rejected'
    | 'payment-received'
    | 'refund'
    | 'document-rejected'
    | 'waitlist-promoted';
  idempotencyKey: string;
  reason?: string;
  amountCents?: number;
  className?: string;
  startNumber?: string;
};

async function queueGroupNotification(
  tx: MailOutboxExecutor,
  organizationId: string,
  groupId: string,
  input: Notification,
  currency = 'EUR',
  paymentReference = '',
) {
  const [recipient] = await tx
    .select({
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
        eq(registrationGroups.organizationId, organizationId),
        eq(registrationGroups.id, groupId),
      ),
    )
    .limit(1);
  if (!recipient?.email) return;
  const locale = resolveParticipantLocale(recipient.locale);
  if (
    !(
      await loadParticipantNotificationTemplate(
        tx,
        organizationId,
        input.templateKey,
        locale,
      )
    ).enabled
  )
    return;
  await enqueueMailOutbox(
    tx as never,
    organizationId,
    {
      eventId: recipient.eventId,
      registrationGroupId: groupId,
      templateKey: input.templateKey,
      templateVersion: 1,
      locale,
      recipient: recipient.email,
      idempotencyKey: input.idempotencyKey,
      variables: {
        recipientName: recipient.name,
        eventName: recipient.eventName,
        // The personal link of this very mail (#291), minted in its transaction.
        ...participantLinkVariables(
          await mintParticipantMailLink(tx, {
            organizationId,
            eventId: recipient.eventId,
            registrationGroupId: groupId,
            recipient: recipient.email,
          }),
          'portalUrl',
          `/events/${encodeURIComponent(recipient.eventSlug)}/my-entry`,
        ),
        reason: input.reason ?? '',
        paymentReference,
        className: input.className ?? '',
        startNumber: input.startNumber ?? '',
        amount: new Intl.NumberFormat(locale === 'en' ? 'en-GB' : 'de-DE', {
          style: 'currency',
          currency: currency.toUpperCase(),
        }).format((input.amountCents ?? 0) / 100),
      },
    },
    tx,
  );
}

export async function queueEntryNotification(
  tx: MailOutboxExecutor,
  organizationId: string,
  entryId: string,
  input: Notification,
) {
  const [entry] = await tx
    .select({
      groupId: entries.registrationGroupId,
      className: eventClasses.name,
      startNumber: entries.assignedStartNumber,
    })
    .from(entries)
    .innerJoin(
      eventClasses,
      and(
        eq(eventClasses.organizationId, entries.organizationId),
        eq(eventClasses.eventId, entries.eventId),
        eq(eventClasses.id, entries.classId),
      ),
    )
    .where(
      and(
        eq(entries.organizationId, organizationId),
        eq(entries.id, entryId),
        sql`${entries.deletedAt} is null`,
      ),
    )
    .limit(1);
  if (entry)
    await queueGroupNotification(tx, organizationId, entry.groupId, {
      ...input,
      className: entry.className,
      startNumber: entry.startNumber ?? '',
    });
}

export async function queueInvoiceNotification(
  tx: MailOutboxExecutor,
  organizationId: string,
  invoiceId: string,
  input: Notification,
) {
  const [invoice] = await tx
    .select()
    .from(invoices)
    .where(
      and(
        eq(invoices.organizationId, organizationId),
        eq(invoices.id, invoiceId),
      ),
    )
    .limit(1);
  if (invoice)
    await queueGroupNotification(
      tx,
      organizationId,
      invoice.registrationGroupId,
      input,
      invoice.currency,
      invoice.paymentReference,
    );
}

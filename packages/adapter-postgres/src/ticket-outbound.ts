import { resolveParticipantLocale } from '@nennbox/contracts';
import { sql } from 'drizzle-orm';
import type { Database } from './database.js';
import { enqueueMailOutbox, type MailOutboxExecutor } from './mail-outbox.js';
import {
  mintParticipantMailLink,
  participantLinkVariables,
} from './participant-access-token.js';
/** Call in the reply transaction: internal notes and participant messages can never mail participants. */
export async function enqueueTicketReplyMail(
  db: Database,
  organizationId: string,
  ticketId: string,
  messageId: string,
  executor?: MailOutboxExecutor,
): Promise<string | null> {
  if (!executor)
    return db.transaction((tx) =>
      enqueueTicketReplyMail(db, organizationId, ticketId, messageId, tx),
    );
  const result =
    await executor.execute(sql`select t.event_id,t.registration_group_id,t.participant_email,t.subject,m.body,coalesce((select g.language from registration_group g where g.organization_id=t.organization_id and g.id=t.registration_group_id),'de') as locale,
      (select e.slug from event e where e.organization_id=t.organization_id and e.id=t.event_id) as event_slug
    from ticket t join ticket_message m on m.organization_id=t.organization_id and m.ticket_id=t.id
    where t.organization_id=${organizationId}::uuid and t.id=${ticketId}::uuid and m.id=${messageId}::uuid
      and m.author='office' and m.internal=false`);
  const row = result.rows[0] as
    | {
        event_id: string;
        registration_group_id: string | null;
        participant_email: string;
        subject: string;
        body: string;
        locale: string;
        event_slug: string | null;
      }
    | undefined;
  if (!row) return null;
  // Ticket replies carry the personal link too (#291), but only when the
  // ticket's address is the group's current contact address; every other
  // recipient gets the plain portal path. Without a registration group the
  // plain portal page is the honest target.
  const portalPath = row.event_slug
    ? `/events/${encodeURIComponent(row.event_slug)}/my-entry`
    : '';
  const portal = participantLinkVariables(
    row.registration_group_id
      ? await mintParticipantMailLink(executor, {
          organizationId,
          eventId: row.event_id,
          registrationGroupId: row.registration_group_id,
          recipient: row.participant_email,
        })
      : null,
    'portalUrl',
    portalPath,
  );
  return enqueueMailOutbox(
    db,
    organizationId,
    {
      eventId: row.event_id,
      registrationGroupId: row.registration_group_id,
      templateKey: 'ticket-message',
      templateVersion: 1,
      locale: resolveParticipantLocale(row.locale),
      recipient: row.participant_email,
      idempotencyKey: 'ticket-message:' + messageId,
      variables: {
        ticketId,
        subject: row.subject,
        body: row.body,
        ...portal,
      },
    },
    executor,
  );
}

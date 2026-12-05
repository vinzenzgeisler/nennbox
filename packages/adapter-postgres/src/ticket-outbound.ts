import { sql } from 'drizzle-orm';
import type { Database } from './database.js';
import { enqueueMailOutbox, type MailOutboxExecutor } from './mail-outbox.js';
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
    await executor.execute(sql`select t.event_id,t.registration_group_id,t.participant_email,t.subject,m.body,coalesce((select g.language from registration_group g where g.organization_id=t.organization_id and g.id=t.registration_group_id),'de') as locale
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
      }
    | undefined;
  if (!row) return null;
  return enqueueMailOutbox(
    db,
    organizationId,
    {
      eventId: row.event_id,
      registrationGroupId: row.registration_group_id,
      templateKey: 'ticket-message',
      templateVersion: 1,
      locale: row.locale === 'en' ? 'en' : 'de',
      recipient: row.participant_email,
      idempotencyKey: 'ticket-message:' + messageId,
      variables: { ticketId, subject: row.subject, body: row.body },
    },
    executor,
  );
}

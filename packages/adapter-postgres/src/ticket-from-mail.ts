import { sql } from 'drizzle-orm';
import type { ParsedInboundMail } from '@nennbox/core';
import type { Database } from './database.js';

/** Resolve a signed original-outbox reference, not a participant-supplied group identifier. */
export async function ticketFromSourceMail(
  tx: Pick<Database, 'execute'>,
  org: string,
  outboxId: string,
  mail: ParsedInboundMail,
): Promise<string | null> {
  const sources = await tx.execute<{
    eventId: string;
    groupId: string;
    email: string;
  }>(sql`select o.event_id as "eventId",o.registration_group_id as "groupId",o.recipient as email
    from email_outbox o join registration_group g on g.organization_id=o.organization_id and g.id=o.registration_group_id and g.event_id=o.event_id
    where o.organization_id=${org}::uuid and o.id=${outboxId}::uuid and o.status='sent'
      and lower(o.recipient)=${mail.sender} and lower(coalesce(g.contact_email,(select p.email from person p where p.organization_id=g.organization_id and p.id=g.person_id)))=${mail.sender}`);
  const source = sources.rows[0];
  if (!source || !mail.senderAuthenticated) return null;
  const event =
    await tx.execute(sql`select id from event where organization_id=${org}::uuid and id=${source.eventId}::uuid and status<>'archived'
    and not exists(select 1 from event_retention_state s where s.organization_id=${org}::uuid and s.event_id=${source.eventId}::uuid and s.erased_at is not null) for share`);
  if (!event.rows.length) return null;
  const ticket = await tx.execute<{
    id: string;
  }>(sql`insert into ticket(organization_id,event_id,registration_group_id,subject,participant_email)
    values(${org}::uuid,${source.eventId}::uuid,${source.groupId}::uuid,${mail.subject.trim().slice(0, 200) || 'E-Mail-Antwort'},${mail.sender}) returning id`);
  const id = ticket.rows[0]!.id;
  await tx.execute(sql`insert into ticket_audit(organization_id,event_id,ticket_id,action,actor,changes)
    values(${org}::uuid,${source.eventId}::uuid,${id}::uuid,'created','inbound-mail','{}')`);
  return id;
}

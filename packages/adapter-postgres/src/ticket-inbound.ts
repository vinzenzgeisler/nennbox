import { ticketFromSourceMail } from './ticket-from-mail.js';
import { randomUUID } from 'node:crypto';
import { sql } from 'drizzle-orm';
import type { Database } from './database.js';
import type { ParsedInboundMail } from '@nennbox/core';

/** Separate claim + fenced transaction: a stalled poller cannot publish after reclamation. */
export function createTicketInboundRepository(db: Database) {
  return {
    async claim(
      organizationId: string,
      messageId: string,
    ): Promise<string | null> {
      const token = randomUUID();
      const result = await db.execute(sql`
        insert into ticket_inbound_mail (organization_id,message_id,status,claim_token,lease_until)
        select ${organizationId}::uuid,${messageId},'processing',${token}::uuid,now()+interval '5 minutes'
        where exists (select 1 from organization where id=${organizationId}::uuid and status='active')
        on conflict (organization_id,message_id) do update
          set claim_token = ${token}::uuid, lease_until = now() + interval '5 minutes'
          where ticket_inbound_mail.status='processing' and ticket_inbound_mail.lease_until < now()
        returning claim_token`);
      return result.rows.length ? token : null;
    },
    async settled(organizationId: string, messageId: string): Promise<boolean> {
      const result =
        await db.execute(sql`select 1 from ticket_inbound_mail where organization_id=${organizationId}::uuid
        and message_id=${messageId} and status in ('published','parked')`);
      return result.rows.length > 0;
    },
    async finish(input: {
      organizationId: string;
      messageId: string;
      token: string;
      ticketId: string | null;
      sourceMailId?: string;
      mail?: ParsedInboundMail;
      reason?: string;
    }): Promise<'published' | 'parked' | 'stale'> {
      return db.transaction(async (tx) => {
        const { organizationId: org, messageId, token, mail } = input;
        await tx.execute(
          sql`select set_config('app.organization_id',${org},true)`,
        );
        // Event-before-receipt ordering serializes retention cascades with ingestion.
        await tx.execute(sql`select e.id from event e where e.organization_id=${org}::uuid and e.id in (
          select event_id from ticket where organization_id=${org}::uuid and id=${input.ticketId}::uuid
          union select event_id from email_outbox where organization_id=${org}::uuid and id=${input.sourceMailId ?? null}::uuid
        ) order by e.id for share`);
        const locked =
          await tx.execute(sql`select message_id from ticket_inbound_mail
          where organization_id=${org}::uuid and message_id=${messageId}
          and status='processing' and claim_token=${token}::uuid and lease_until > now() for update`);
        if (!locked.rows.length) return 'stale';
        const routedTicket =
          input.ticketId ??
          (input.sourceMailId && mail && !input.reason
            ? await ticketFromSourceMail(tx, org, input.sourceMailId, mail)
            : null);
        let reason = input.reason ?? 'unroutable';
        let published = false;
        let scopedTicketId: string | null = null;
        if (routedTicket && mail && !input.reason) {
          // Lock event before ticket, matching archive/retention lock ordering.
          const event = await tx.execute(sql`select e.id from event e
            where e.organization_id=${org}::uuid and e.status <> 'archived'
            and e.id in (select event_id from ticket where organization_id=${org}::uuid and id=${routedTicket}::uuid)
            and not exists (select 1 from event_retention_state s where s.organization_id=e.organization_id and s.event_id=e.id and s.erased_at is not null)
            for share`);
          const ticket = event.rows.length
            ? await tx.execute(sql`select id,event_id,participant_email from ticket
            where organization_id=${org}::uuid and id=${routedTicket}::uuid for update`)
            : null;
          const row = ticket?.rows[0] as
            | { id: string; event_id: string; participant_email: string }
            | undefined;
          if (row) scopedTicketId = row.id;
          if (!row) reason = 'ticket-unavailable';
          else if (row.participant_email.trim().toLowerCase() !== mail.sender)
            reason = 'sender-mismatch';
          else if (!mail.senderAuthenticated) reason = 'sender-unverified';
          else {
            await tx.execute(sql`insert into ticket_message (organization_id,event_id,ticket_id,body,author)
              values (${org}::uuid,${row.event_id}::uuid,${row.id}::uuid,${mail.text},'participant')`);
            await tx.execute(
              sql`update ticket set status='open',updated_at=now() where organization_id=${org}::uuid and id=${row.id}::uuid`,
            );
            await tx.execute(sql`insert into ticket_audit (organization_id,event_id,ticket_id,action,actor,changes)
              values (${org}::uuid,${row.event_id}::uuid,${row.id}::uuid,'replied','inbound-mail',
                ${JSON.stringify({ channel: 'email', messageId })}::jsonb)`);
            published = true;
          }
        }
        await tx.execute(sql`update ticket_inbound_mail set status=${published ? 'published' : 'parked'},
          ticket_id=${scopedTicketId}::uuid,reason=${published ? null : reason},
          sender=${!published && scopedTicketId ? (mail?.sender ?? null) : null},subject=${!published && scopedTicketId ? (mail?.subject ?? null) : null},
          body=${!published && scopedTicketId ? (mail?.text.slice(0, 20000) ?? null) : null}
          where organization_id=${org}::uuid and message_id=${messageId} and claim_token=${token}::uuid`);
        return published ? 'published' : 'parked';
      });
    },
    async cleanup(organizationId: string) {
      await db.execute(sql`update ticket_inbound_mail set sender=null,subject=null,body=null
        where organization_id=${organizationId}::uuid and created_at < now()-interval '30 days'
        and (sender is not null or body is not null or subject is not null)`);
    },
  };
}

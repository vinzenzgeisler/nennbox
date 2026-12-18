import { sql } from 'drizzle-orm';
import type { TicketMailboxRepository, ParkedTicketMail } from '@nennbox/core';
import type { Database } from './database.js';
import { office } from './ticket-support.js';
import { createPostgresTicketRepository } from './tickets.js';
import { withOrganizationTransaction } from './guards/organization-transaction.js';

export function createTicketMailboxRepository(
  db: Database,
): TicketMailboxRepository {
  return {
    async parked(ctx) {
      office(ctx);
      const result = await db.execute<
        ParkedTicketMail & Record<string, unknown>
      >(sql`select message_id as "messageId",status,reason,sender,subject,body,created_at::text as "createdAt"
        from ticket_inbound_mail where organization_id=${ctx.organizationId} and status in ('parked','failed')
        order by created_at desc limit 100`);
      return result.rows;
    },
    async discard(ctx, messageId) {
      office(ctx, true);
      const result =
        await db.execute(sql`update ticket_inbound_mail set status='discarded',sender=null,subject=null,body=null
        where organization_id=${ctx.organizationId} and message_id=${messageId} and status in ('parked','failed') returning 1`);
      return result.rows.length > 0;
    },
    async assign(ctx, messageId, ticketId) {
      office(ctx, true);
      const taken = await withOrganizationTransaction(db, ctx, async (tx) => {
        const result = await tx.execute<{
          sender: string | null;
          subject: string | null;
          body: string | null;
        }>(sql`with old as (select message_id,sender,subject,body from ticket_inbound_mail
            where organization_id=${ctx.organizationId} and message_id=${messageId} and status in ('parked','failed') for update)
          update ticket_inbound_mail t set status='discarded',sender=null,subject=null,body=null
          from old where t.organization_id=${ctx.organizationId} and t.message_id=old.message_id
          returning old.sender,old.subject,old.body`);
        const row = result.rows[0];
        if (!row) return null;
        const note = [
          'Zugeordnete E-Mail von ' + (row.sender ?? 'unbekanntem Absender'),
          row.subject ? 'Betreff: ' + row.subject : null,
          '',
          row.body ?? '(kein Text)',
        ]
          .filter((line) => line !== null)
          .join('\n')
          .slice(0, 20000);
        const reply = await createPostgresTicketRepository(tx).reply(
          ctx,
          ticketId,
          {
            author: 'office',
            internal: true,
            body: note,
          },
        );
        // Unknown/unwritable ticket: abort so the mail stays parked.
        if (!reply) throw new Error('Ticket not found');
        return true;
      }).catch((error: unknown) => {
        if (error instanceof Error && error.message === 'Ticket not found')
          return null;
        throw error;
      });
      return taken === true;
    },
    async assignees(ctx) {
      office(ctx);
      const result = await db.execute<{
        id: string;
        name: string;
      }>(sql`select m.user_identity_id as id,
        coalesce(nullif(u.display_name,''),u.email,'Team') as name
        from organization_membership m join user_identity u on u.id=m.user_identity_id
        where m.organization_id=${ctx.organizationId} and m.status='active' and m.role in ('admin','office')
        order by name,m.user_identity_id`);
      return result.rows;
    },
  };
}

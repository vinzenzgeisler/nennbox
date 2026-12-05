import { sql } from 'drizzle-orm';
import type { TicketMailboxRepository, ParkedTicketMail } from '@nennbox/core';
import type { Database } from './database.js';
import { office } from './ticket-support.js';

export function createTicketMailboxRepository(
  db: Database,
): TicketMailboxRepository {
  return {
    async parked(ctx) {
      office(ctx);
      const result = await db.execute<
        ParkedTicketMail & Record<string, unknown>
      >(sql`select message_id as "messageId",reason,sender,subject,body,created_at::text as "createdAt"
        from ticket_inbound_mail where organization_id=${ctx.organizationId} and status='parked'
        and (sender is not null or body is not null) order by created_at desc limit 100`);
      return result.rows;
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

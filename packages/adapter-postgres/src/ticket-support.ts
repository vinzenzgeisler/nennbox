import { sql } from 'drizzle-orm';
import type {
  RequestContext,
  Ticket,
  TicketDetail,
  TicketMessage,
  TicketAudit,
} from '@nennbox/core';
import type { Database } from './database.js';

export function office(ctx: RequestContext, write = false) {
  if (!ctx.permissions.has(write ? 'ticket:write' : 'ticket:read'))
    throw new Error('Forbidden');
}
export function participant(ctx: RequestContext, group?: string) {
  if (group === undefined) office(ctx);
  else if (!group) throw new Error('Forbidden');
}
export const ticketColumns = sql`id, event_id as "eventId", registration_group_id as "registrationGroupId",
  entry_id as "entryId", subject, participant_email as "participantEmail", status,
  assignee_id as "assigneeId", created_at::text as "createdAt", updated_at::text as "updatedAt"`;
export const unread = (
  publicOnly: boolean,
) => sql`(select count(*)::int from ticket_message m
  where m.organization_id=t.organization_id and m.ticket_id=t.id
  and ${publicOnly ? sql`m.author <> 'participant' and not m.internal` : sql`m.author = 'participant'`}
  and m.created_at > coalesce((select read_at from ticket_read r
    where r.organization_id=t.organization_id and r.ticket_id=t.id
    and r.audience=${publicOnly ? 'participant' : 'office'}), '-infinity'::timestamptz))`;
export function ticket(row: Ticket): Ticket {
  return {
    ...row,
    createdAt: new Date(row.createdAt).toISOString(),
    updatedAt: new Date(row.updatedAt).toISOString(),
  };
}
export async function audit(
  db: Database,
  ctx: RequestContext,
  row: Ticket,
  action: TicketAudit['action'],
  changes: Record<string, unknown>,
  author?: string,
) {
  const actor =
    author === 'participant'
      ? 'participant'
      : ctx.subject
        ? `${ctx.subject.issuer}|${ctx.subject.subject}`
        : 'system';
  await db.execute(sql`insert into ticket_audit (organization_id,event_id,ticket_id,action,actor,changes)
    values (${ctx.organizationId},${row.eventId},${row.id},${action},${actor},${JSON.stringify(changes)}::jsonb)`);
}
export async function detail(
  db: Database,
  ctx: RequestContext,
  id: string,
  group?: string,
  publicOnly = false,
): Promise<TicketDetail | null> {
  const rows = await db.execute<
    Ticket & Record<string, unknown>
  >(sql`select ${ticketColumns}, ${unread(publicOnly)} as "unreadCount"
    from ticket t where organization_id=${ctx.organizationId} and id=${id}
    ${group === undefined ? sql`` : sql`and registration_group_id=${group}`}`);
  const row = rows.rows[0];
  if (!row) return null;
  const messages = await db.execute<
    TicketMessage & Record<string, unknown>
  >(sql`select id,ticket_id as "ticketId",body,author,internal,created_at::text as "createdAt"
    from ticket_message where organization_id=${ctx.organizationId} and ticket_id=${id}
    ${publicOnly ? sql`and not internal` : sql``} order by created_at,id`);
  const audits = publicOnly
    ? []
    : (
        await db.execute<
          TicketAudit & Record<string, unknown>
        >(sql`select id,action,actor,changes,occurred_at::text as "occurredAt"
    from ticket_audit where organization_id=${ctx.organizationId} and ticket_id=${id} order by occurred_at,id`)
      ).rows;
  const last = messages.rows.at(-1);
  if (last)
    await db.execute(sql`insert into ticket_read(organization_id,ticket_id,audience,read_at)
    values (${ctx.organizationId},${id},${publicOnly ? 'participant' : 'office'},${last.createdAt}::timestamptz)
    on conflict (organization_id,ticket_id,audience) do update set read_at=greatest(ticket_read.read_at,excluded.read_at)`);
  return {
    ...ticket(row),
    assigneeId: publicOnly ? null : row.assigneeId,
    messages: messages.rows.map((m) => ({
      ...m,
      createdAt: new Date(m.createdAt).toISOString(),
    })),
    audit: audits.map((a) => ({
      ...a,
      occurredAt: new Date(a.occurredAt).toISOString(),
    })),
  };
}

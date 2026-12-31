import { sql } from 'drizzle-orm';
import { enqueueTicketReplyMail } from './ticket-outbound.js';
import {
  assertTicketStatus,
  validateTicketText,
  type Ticket,
  type TicketRepository,
} from '@nennbox/core';
import type { Database } from './database.js';
import { uuidPattern } from './database.js';
import { withOrganizationTransaction } from './guards/organization-transaction.js';
import {
  lockEventShared,
  lockWritableEvent,
} from './guards/event-write-guard.js';
import {
  audit,
  detail,
  office,
  participant,
  ticket,
  ticketColumns,
  unread,
} from './ticket-support.js';

export function createPostgresTicketRepository(db: Database): TicketRepository {
  return {
    async list(ctx, filter) {
      participant(ctx, filter.registrationGroupId);
      if (filter.status !== undefined) assertTicketStatus(filter.status);
      const publicOnly =
        filter.registrationGroupId !== undefined &&
        !ctx.permissions.has('ticket:read');
      const rows = await db.execute<
        Ticket & Record<string, unknown>
      >(sql`select ${ticketColumns}, ${unread(publicOnly)} as "unreadCount"
        from ticket t where organization_id=${ctx.organizationId}
        ${ctx.eventIds !== undefined ? sql`and event_id = any(${sql.param(ctx.eventIds)}::uuid[])` : sql``}
        ${filter.eventId ? sql`and event_id=${filter.eventId}` : sql``}
        ${filter.registrationGroupId ? sql`and registration_group_id=${filter.registrationGroupId}` : sql``}
        ${filter.entryId ? sql`and entry_id=${filter.entryId}` : sql``}
        ${filter.status ? sql`and status=${filter.status}` : sql``}
        ${filter.search ? sql`and (strpos(lower(subject),lower(${filter.search})) > 0 or strpos(lower(participant_email),lower(${filter.search})) > 0)` : sql``}
        ${filter.assignee === 'unassigned' ? sql`and assignee_id is null` : filter.assignee === 'me' ? sql`and assignee_id in (select id from user_identity where issuer=${ctx.subject?.issuer ?? ''} and subject=${ctx.subject?.subject ?? ''})` : filter.assignee ? sql`and assignee_id=${filter.assignee}` : sql``}
        ${filter.olderThanDays ? sql`and updated_at < now() - (${filter.olderThanDays} * interval '1 day')` : sql``}
        order by ${filter.sort === 'oldest' ? sql`updated_at asc,id asc` : filter.sort === 'created' ? sql`created_at desc,id desc` : sql`updated_at desc,id desc`} limit 200`);
      return rows.rows.map((row) => ({
        ...ticket(row),
        assigneeId: publicOnly ? null : row.assigneeId,
      }));
    },
    async get(ctx, id, options = {}) {
      const publicOnly =
        options.publicOnly === true ||
        options.registrationGroupId !== undefined;
      participant(ctx, options.registrationGroupId);
      if (publicOnly && !options.registrationGroupId) office(ctx);
      if (!uuidPattern.test(id)) return null;
      return withOrganizationTransaction(db, ctx, async (tx) => {
        const found = await tx.execute<{ eventId: string }>(
          sql`select event_id as "eventId" from ticket where organization_id=${ctx.organizationId} and id=${id}`,
        );
        if (!found.rows[0]) return null;
        await lockEventShared(tx, ctx.organizationId, found.rows[0].eventId);
        return detail(tx, ctx, id, options.registrationGroupId, publicOnly);
      });
    },
    async create(ctx, input) {
      if (input.author === 'office') office(ctx, true);
      else if (input.author !== 'participant' || !input.registrationGroupId)
        throw new Error('Forbidden');
      const subject = validateTicketText(input.subject, 'subject');
      const body = validateTicketText(input.body, 'body');
      const email = input.participantEmail.trim().toLowerCase();
      if (email.length > 320 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
        throw new Error('Invalid participant email');
      return withOrganizationTransaction(db, ctx, async (tx) => {
        if (!(await lockWritableEvent(tx, ctx.organizationId, input.eventId)))
          throw new Error('Event not found');
        let group = input.registrationGroupId ?? null;
        if (input.entryId) {
          const entry = await tx.execute<{
            group: string;
          }>(sql`select registration_group_id as "group" from entry
            where organization_id=${ctx.organizationId} and event_id=${input.eventId} and id=${input.entryId} and deleted_at is null`);
          if (
            !entry.rows[0] ||
            (group !== null && group !== entry.rows[0].group)
          )
            throw new Error('Ticket entry scope mismatch');
          group = entry.rows[0].group;
        }
        const result = await tx.execute<
          Ticket & Record<string, unknown>
        >(sql`insert into ticket
          (organization_id,event_id,registration_group_id,entry_id,subject,participant_email)
          values (${ctx.organizationId},${input.eventId},${group},${input.entryId ?? null},${subject},${email})
          returning ${ticketColumns}`);
        const row = result.rows[0]!;
        const message = await tx.execute<{
          id: string;
        }>(sql`insert into ticket_message (organization_id,event_id,ticket_id,body,author)
          values (${ctx.organizationId},${row.eventId},${row.id},${body},${input.author}) returning id`);
        if (input.author === 'office')
          await enqueueTicketReplyMail(
            db,
            ctx.organizationId,
            row.id,
            message.rows[0]!.id,
            tx,
          );
        await audit(tx, ctx, row, 'created', {}, input.author);
        return (await detail(
          tx,
          ctx,
          row.id,
          input.author === 'participant'
            ? input.registrationGroupId
            : undefined,
          input.author === 'participant',
        ))!;
      });
    },
    async reply(ctx, id, input) {
      const publicOnly = input.author === 'participant';
      if (publicOnly) {
        if (!input.registrationGroupId || input.internal)
          throw new Error('Forbidden');
      } else office(ctx, true);
      if (!['participant', 'office', 'system'].includes(input.author))
        throw new Error('Invalid ticket author');
      const body = validateTicketText(input.body, 'body');
      if (!uuidPattern.test(id)) return null;
      return withOrganizationTransaction(db, ctx, async (tx) => {
        const found = await tx.execute<
          Ticket & Record<string, unknown>
        >(sql`select ${ticketColumns} from ticket where organization_id=${ctx.organizationId} and id=${id}
          ${input.registrationGroupId ? sql`and registration_group_id=${input.registrationGroupId}` : sql``}`);
        const row = found.rows[0];
        if (!row) return null;
        if (!(await lockWritableEvent(tx, ctx.organizationId, row.eventId)))
          return null;
        await tx.execute(
          sql`select id from ticket where organization_id=${ctx.organizationId} and id=${id} for update`,
        );
        const message = await tx.execute<{
          id: string;
        }>(sql`insert into ticket_message (organization_id,event_id,ticket_id,body,author,internal)
          values (${ctx.organizationId},${row.eventId},${id},${body},${input.author},${input.internal ?? false}) returning id`);
        if (input.author === 'office' && !input.internal)
          await enqueueTicketReplyMail(
            db,
            ctx.organizationId,
            id,
            message.rows[0]!.id,
            tx,
          );
        // Participant activity reopens resolved/waiting tickets; a public office reply to an open ticket waits for the participant; internal notes never change status.
        const updated = await tx.execute<{
          status: Ticket['status'];
        }>(sql`update ticket set updated_at=clock_timestamp(),status=case when ${publicOnly} then 'open'
          when ${input.author === 'office' && !(input.internal ?? false)} and status='open' then 'waiting_participant'
          else status end
          where organization_id=${ctx.organizationId} and id=${id} returning status`);
        await audit(
          tx,
          ctx,
          row,
          'replied',
          {
            author: input.author,
            internal: input.internal ?? false,
            ...(updated.rows[0]?.status !== row.status
              ? { status: updated.rows[0]?.status }
              : {}),
          },
          input.author,
        );
        return detail(tx, ctx, id, input.registrationGroupId, publicOnly);
      });
    },
    async update(ctx, id, input) {
      office(ctx, true);
      if (input.status !== undefined) assertTicketStatus(input.status);
      if (input.assigneeId != null && !uuidPattern.test(input.assigneeId))
        throw new Error('Invalid assignee');
      if (!uuidPattern.test(id)) return null;
      return withOrganizationTransaction(db, ctx, async (tx) => {
        const found = await tx.execute<Ticket & Record<string, unknown>>(
          sql`select ${ticketColumns} from ticket where organization_id=${ctx.organizationId} and id=${id}`,
        );
        const row = found.rows[0];
        if (!row) return null;
        if (!(await lockWritableEvent(tx, ctx.organizationId, row.eventId)))
          return null;
        if (input.assigneeId) {
          const member = await tx.execute(
            sql`select user_identity_id from organization_membership where organization_id=${ctx.organizationId} and user_identity_id=${input.assigneeId} and status='active'`,
          );
          if (!member.rows.length) throw new Error('Invalid assignee');
        }
        await tx.execute(sql`update ticket set status=${input.status === undefined ? sql`status` : input.status},
          assignee_id=${input.assigneeId === undefined ? sql`assignee_id` : input.assigneeId},updated_at=clock_timestamp()
          where organization_id=${ctx.organizationId} and id=${id}`);
        await audit(tx, ctx, row, 'updated', { ...input });
        return detail(tx, ctx, id);
      });
    },
    async unreadCount(ctx) {
      office(ctx);
      const rows = await db.execute<{
        count: number;
      }>(sql`select coalesce(sum(${unread(false)}),0)::int as count
        from ticket t where organization_id=${ctx.organizationId} and status <> 'resolved'
        ${ctx.eventIds !== undefined ? sql`and event_id = any(${sql.param(ctx.eventIds)}::uuid[])` : sql``}`);
      return rows.rows[0]!.count;
    },
  };
}

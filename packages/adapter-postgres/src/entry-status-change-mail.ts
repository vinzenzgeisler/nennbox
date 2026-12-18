import { resolveParticipantLocale } from '@nennbox/contracts';
import { and, desc, eq, sql } from 'drizzle-orm';
import type { RequestContext } from '@nennbox/core';
import { entries, people, registrationGroups } from './schema/entries.js';
import { entryNotes } from './schema/entry-admin.js';
import { events, organizations } from './schema/organization.js';
import { enqueueMailOutbox, type MailOutboxExecutor } from './mail-outbox.js';
import {
  mintParticipantMailLink,
  participantLinkVariables,
} from './participant-access-token.js';
import type { Database } from './database.js';

type WorkflowNotification = {
  workflowRevisionId: string;
  notification: {
    statusKey: string;
    statusLabelDe: string;
    statusLabelEn: string;
  };
};

/** Organizer-configured notification for one specific workflow status. */
export async function queueWorkflowStatusMail(
  db: Database,
  tx: MailOutboxExecutor & Pick<Database, 'select'>,
  ctx: RequestContext,
  id: string,
  row: { eventId: string; registrationGroupId: string },
  workflow: WorkflowNotification,
  fromStatus: string,
  toStatus: string,
) {
  const [recipient] = await tx
    .select({
      email: sql<
        string | null
      >`coalesce(${registrationGroups.contactEmail}, ${people.email})`,
      recipientName: sql<string>`concat_ws(' ', ${people.firstName}, ${people.lastName})`,
      eventName: events.name,
      orgaCode: entries.orgaCode,
      locale: organizations.locale,
    })
    .from(entries)
    .innerJoin(
      events,
      and(
        eq(events.id, entries.eventId),
        eq(events.organizationId, entries.organizationId),
      ),
    )
    .innerJoin(organizations, eq(organizations.id, entries.organizationId))
    .innerJoin(
      people,
      and(
        eq(people.id, entries.driverPersonId),
        eq(people.organizationId, entries.organizationId),
      ),
    )
    .innerJoin(
      registrationGroups,
      and(
        eq(registrationGroups.id, entries.registrationGroupId),
        eq(registrationGroups.organizationId, entries.organizationId),
      ),
    )
    .where(
      and(eq(entries.organizationId, ctx.organizationId), eq(entries.id, id)),
    )
    .limit(1);
  if (recipient?.email) {
    const [driverNote] = await tx
      .select({ body: entryNotes.body })
      .from(entryNotes)
      .where(
        and(
          eq(entryNotes.organizationId, ctx.organizationId),
          eq(entryNotes.entryId, id),
          eq(entryNotes.visibility, 'driver'),
        ),
      )
      .orderBy(desc(entryNotes.createdAt))
      .limit(1);
    await enqueueMailOutbox(
      db,
      ctx.organizationId,
      {
        eventId: row.eventId,
        registrationGroupId: row.registrationGroupId,
        templateKey: 'status-change',
        templateVersion: 1,
        locale: resolveParticipantLocale(recipient.locale),
        recipient: recipient.email,
        idempotencyKey: `entry-status:${id}:${workflow.workflowRevisionId}:${fromStatus}:${toStatus}`,
        correlationId: ctx.correlationId,
        variables: {
          recipientName: recipient.recipientName,
          eventName: recipient.eventName,
          orgaCode: recipient.orgaCode,
          statusKey: workflow.notification.statusKey,
          statusLabelDe: workflow.notification.statusLabelDe,
          statusLabelEn: workflow.notification.statusLabelEn,
          driverNote: driverNote?.body ?? '',
          // Status mails carry the personal link as well (#291).
          ...participantLinkVariables(
            await mintParticipantMailLink(tx, {
              organizationId: ctx.organizationId,
              eventId: row.eventId,
              registrationGroupId: row.registrationGroupId,
              recipient: recipient.email,
            }),
            'portalUrl',
            '',
          ),
        },
      },
      tx,
    );
  }
}

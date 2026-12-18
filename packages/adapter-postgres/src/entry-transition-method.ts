import { lockWritableEventOfEntry } from './guards/event-write-guard.js';
import { entries } from './schema/entries.js';
import { entryAuditEvents } from './schema/entry-audit.js';
import { eq, and } from 'drizzle-orm';
import { sql } from 'drizzle-orm';
import { queueEntryNotification } from './participants/notifications/participant-notification-mail.js';
import { queueWorkflowStatusMail } from './entry-status-change-mail.js';
import { projectEntryRows } from './entry-projection.js';
import type { Database } from './database.js';
import type { EntryRepository } from '@nennbox/core';
import { attachAdminEntryDetails } from './entry-admin-details.js';
import {
  releasesPlace,
  participantStatusEvent,
  type EntryWorkflowCategory,
} from '@nennbox/core';
import { offerWaitlistSeat } from './waitlist-offer.js';
import { seatOrWaitlistReactivated } from './entry-reactivation.js';
import {
  guardRefundTransition,
  invalidateReactivatedRefunds,
} from './payments/refund-transition.js';
import { openRefundIntent } from './payments/payment-refund-intents.js';
import { assertReadyAdmission } from './workbasket-admission.js';
import { workbasketTransaction } from './workbasket-transaction.js';
import { retryOnConflict } from './transaction-retry.js';

export function createEntryTransitionMethod(
  db: Database,
): Required<Pick<EntryRepository, 'transition'>> {
  return {
    transition: async (
      ctx,
      id,
      transition,
      fromStatus,
      toStatus,
      actor,
      reason,
      workflow,
      readiness,
    ) =>
      retryOnConflict(() =>
        workbasketTransaction(db, !!readiness, async (tx) => {
          if (!ctx.permissions.has('entry:write')) throw new Error('Forbidden');
          // Lock order: event (share) first, then invoice, then entry rows.
          await lockWritableEventOfEntry(tx, ctx.organizationId, id);
          if (readiness)
            await assertReadyAdmission(
              tx,
              ctx,
              id,
              readiness.eventId,
              workflow,
            );
          if (transition === 'acceptance')
            await guardRefundTransition(tx, ctx.organizationId, id, toStatus);
          const [previous] =
            transition === 'acceptance'
              ? await tx
                  .select({ category: entries.acceptanceCategory })
                  .from(entries)
                  .where(
                    and(
                      eq(entries.organizationId, ctx.organizationId),
                      eq(entries.id, id),
                    ),
                  )
              : [];
          const statusColumn =
            transition === 'verification'
              ? entries.verificationStatus
              : entries.acceptanceStatus;
          const [updatedRow] = await tx
            .update(entries)
            .set({
              [transition === 'verification'
                ? 'verificationStatus'
                : 'acceptanceStatus']: toStatus,
            })
            .where(
              and(
                eq(entries.organizationId, ctx.organizationId),
                eq(entries.id, id),
                eq(statusColumn, fromStatus),
                ...(workflow
                  ? [
                      eq(
                        entries.workflowRevisionId,
                        workflow.workflowRevisionId,
                      ),
                    ]
                  : []),
                sql`${entries.deletedAt} is null`,
              ),
            )
            .returning();
          if (!updatedRow) return null;
          let row = updatedRow;
          const [audit] = await tx
            .insert(entryAuditEvents)
            .values({
              organizationId: ctx.organizationId,
              entryId: id,
              transition,
              fromStatus,
              toStatus,
              actor,
              reason,
              workflowRevisionId:
                workflow?.workflowRevisionId ?? row.workflowRevisionId!,
              ...(workflow ? { statusCategory: workflow.statusCategory } : {}),
            })
            .returning({ id: entryAuditEvents.id });
          // Reactivation: a released place is taken again, or the class is full.
          let redirectedToWaitlist = false;
          if (
            transition === 'acceptance' &&
            releasesPlace(previous?.category ?? '') &&
            row.acceptanceCategory !== null &&
            !releasesPlace(row.acceptanceCategory) &&
            row.acceptanceCategory !== 'waitlisted'
          ) {
            redirectedToWaitlist =
              (await seatOrWaitlistReactivated(tx, ctx, row)) !== null;
            if (redirectedToWaitlist)
              row = (
                await tx
                  .select()
                  .from(entries)
                  .where(
                    and(
                      eq(entries.organizationId, ctx.organizationId),
                      eq(entries.id, id),
                    ),
                  )
              )[0]!;
          }
          if (
            transition === 'acceptance' &&
            (row.acceptanceCategory === 'withdrawn' ||
              row.acceptanceCategory === 'rejected')
          ) {
            await offerWaitlistSeat({
              tx,
              ctx,
              eventId: row.eventId,
              classId: row.classId,
              automatic: true,
            });
            await openRefundIntent(
              tx,
              ctx.organizationId,
              id,
              row.acceptanceCategory === 'withdrawn' ? 'withdrawn' : 'rejected',
            );
          }
          if (transition === 'acceptance')
            await invalidateReactivatedRefunds(tx, ctx.organizationId, id);
          // The target's notification would announce a status the entry no longer has.
          if (
            transition === 'acceptance' &&
            workflow?.notification &&
            !redirectedToWaitlist
          ) {
            if (workflow.notification.templateKey)
              await queueEntryNotification(tx, ctx.organizationId, id, {
                templateKey: workflow.notification.templateKey,
                idempotencyKey: `entry-status:${audit!.id}`,
              });
            else
              await queueWorkflowStatusMail(
                db,
                tx,
                ctx,
                id,
                row,
                { ...workflow, notification: workflow.notification },
                fromStatus,
                toStatus,
              );
          }
          // Category semantics remain stable when clubs rename their workflow statuses.
          // An explicitly configured status notification replaces the category default.
          else if (transition === 'acceptance' && !redirectedToWaitlist) {
            const category = row.acceptanceCategory;
            const templateKey = participantStatusEvent(
              previous?.category as EntryWorkflowCategory | null,
              category as EntryWorkflowCategory | null,
            );
            if (templateKey && previous?.category !== category)
              await queueEntryNotification(tx, ctx.organizationId, id, {
                templateKey,
                // The audit UUID distinguishes a genuine repeated transition from a retry.
                idempotencyKey: `entry-status:${audit!.id}`,
              });
          }
          // Return the same read model as entry detail, including the audit just written.
          const projected = await projectEntryRows(tx, ctx, [row]);
          return (await attachAdminEntryDetails(tx, ctx, projected))[0] ?? null;
        }),
      ),
  };
}

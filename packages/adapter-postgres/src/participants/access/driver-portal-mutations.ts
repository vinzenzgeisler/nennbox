import { lockWritableEvent } from '../../guards/event-write-guard.js';
import { and, eq, isNull, ne } from 'drizzle-orm';
import { entryStatusCategory } from '../../entry-status-category.js';
import { assertWorkflowTransition } from '@nennbox/core';
import { createEntryWorkflowRepository } from '../../entry-workflow.js';
import { entryAuditEvents } from '../../schema/entry-audit.js';
import {
  driverPortalLinks,
  driverPortalSessions,
} from '../../schema/driver-portal.js';
import { participantMailTokens } from '../../schema/participant-access.js';
import type { RequestContext } from '@nennbox/core';
import { entries } from '../../schema/entries.js';
import type { Database } from '../../database.js';
import { guardRefundTransition } from '../../payments/refund-transition.js';
import { openRefundIntent } from '../../payments/payment-refund-intents.js';
import type { createDriverPortalAccess } from './driver-portal-access.js';
export function createDriverPortalMutations(
  db: Database,
  ownsEntry: ReturnType<typeof createDriverPortalAccess>['ownsEntry'],
) {
  return {
    async withdraw(ctx: RequestContext, token: string, entryId: string) {
      const entry = await ownsEntry(ctx, token, entryId);
      if (!entry || entry.statusCategory === 'withdrawn') return false;
      const pinned = await createEntryWorkflowRepository(db).getPinnedForEntry(
        ctx,
        entryId,
      );
      const target = pinned?.workflow.statuses.find(
        (status) => status.category === 'withdrawn',
      );
      if (!pinned || !target) return false;
      try {
        assertWorkflowTransition(
          pinned.workflow,
          entry.status,
          target.id ?? target.key,
          'Participant withdrew entry',
        );
      } catch {
        return false;
      }
      return db.transaction(async (tx) => {
        if (!(await lockWritableEvent(tx, ctx.organizationId, entry.eventId)))
          return false;
        await guardRefundTransition(
          tx,
          ctx.organizationId,
          entryId,
          target.id ?? target.key,
        );
        const now = new Date();
        const [updated] = await tx
          .update(entries)
          .set({ acceptanceStatus: target.id ?? target.key })
          .where(
            and(
              eq(entries.organizationId, ctx.organizationId),
              eq(entries.id, entryId),
              eq(entries.registrationGroupId, entry.groupId),
              eq(entries.acceptanceStatus, entry.status),
              isNull(entries.deletedAt),
            ),
          )
          .returning({ id: entries.id });
        if (!updated) return false;
        await tx.insert(entryAuditEvents).values({
          organizationId: ctx.organizationId,
          entryId,
          transition: 'acceptance',
          fromStatus: entry.status,
          toStatus: target.id ?? target.key,
          actor: 'driver-portal',
          reason: 'Participant withdrew entry',
          statusCategory: 'withdrawn',
          workflowRevisionId: pinned.id,
        });
        await openRefundIntent(tx, ctx.organizationId, entryId, 'withdrawn');
        const [active] = await tx
          .select({ id: entries.id })
          .from(entries)
          .where(
            and(
              eq(entries.organizationId, ctx.organizationId),
              eq(entries.registrationGroupId, entry.groupId),
              ne(entryStatusCategory(), 'withdrawn'),
              isNull(entries.deletedAt),
            ),
          )
          .limit(1);
        if (!active) {
          // A later office reactivation must not restore this credential's rights.
          await tx
            .update(driverPortalSessions)
            .set({ healthErasureOnly: true })
            .where(
              and(
                eq(driverPortalSessions.organizationId, ctx.organizationId),
                eq(driverPortalSessions.registrationGroupId, entry.groupId),
                isNull(driverPortalSessions.revokedAt),
              ),
            );
          await tx
            .update(driverPortalLinks)
            .set({ revokedAt: now })
            .where(
              and(
                eq(driverPortalLinks.organizationId, ctx.organizationId),
                eq(driverPortalLinks.registrationGroupId, entry.groupId),
                isNull(driverPortalLinks.revokedAt),
                isNull(driverPortalLinks.consumedAt),
              ),
            );
          // Personal mail links die with the last active entry (#291); only the
          // narrowed health-erasure sessions above keep the erasure right alive.
          await tx
            .update(participantMailTokens)
            .set({ revokedAt: now })
            .where(
              and(
                eq(participantMailTokens.organizationId, ctx.organizationId),
                eq(participantMailTokens.registrationGroupId, entry.groupId),
                isNull(participantMailTokens.revokedAt),
              ),
            );
        }
        return true;
      });
    },
  };
}

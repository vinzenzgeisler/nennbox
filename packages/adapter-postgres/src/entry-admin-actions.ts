import { lockWritableEvent } from './guards/event-write-guard.js';
import { entryHoldsClassSeat } from './entry-occupancy.js';
import { and, asc, eq, ne, sql } from 'drizzle-orm';
import {
  type EntryAdminActionResult,
  type EntryAdminActionsRepository,
} from '@nennbox/core';
import type { Database } from './database.js';
import { entries } from './schema/entries.js';
import {
  entryAdminActionAuditEvents,
  entryNotes,
} from './schema/entry-admin.js';
import { changeClass } from './entry-admin-action-class.js';
import { adjustAmount } from './entry-admin-action-amount.js';
import { lockInvoiceOfGroup } from './payments/refund-transition.js';
import { retryOnConflict } from './transaction-retry.js';
import { reconcileParticipantMemory } from './participants/memory/participant-memory-reconcile.js';
import { eventClasses } from './schema/organization.js';

export function createEntryAdminActionsRepository(
  db: Database,
): EntryAdminActionsRepository {
  return {
    availableActions: async (ctx, entryId) => {
      const [entry] = await db
        .select({
          eventId: entries.eventId,
          classId: entries.classId,
          deletedAt: entries.deletedAt,
          hasPrice: entries.priceSnapshot,
        })
        .from(entries)
        .where(
          and(
            eq(entries.organizationId, ctx.organizationId),
            eq(entries.id, entryId),
            sql`${entries.deletedAt} is null`,
          ),
        )
        .limit(1);
      if (!entry || entry.deletedAt) return [];
      const actions = ['note:internal', 'note:driver', 'delete'];
      if (entry.hasPrice) actions.push('adjust_amount');
      const classes = await db
        .select()
        .from(eventClasses)
        .where(
          and(
            eq(eventClasses.organizationId, ctx.organizationId),
            eq(eventClasses.eventId, entry.eventId),
            eq(eventClasses.closed, false),
            ne(eventClasses.id, entry.classId),
          ),
        );
      const eligibleClasses: string[] = [];
      for (const target of classes) {
        if (target.maxParticipants === null) {
          eligibleClasses.push(target.id);
          continue;
        }
        const [occupancy] = await db
          .select({ count: sql<number>`count(*)::int` })
          .from(entries)
          .where(
            and(
              eq(entries.organizationId, ctx.organizationId),
              eq(entries.classId, target.id),
              sql`${entries.deletedAt} is null`,
              entryHoldsClassSeat(),
            ),
          );
        if ((occupancy?.count ?? 0) < target.maxParticipants)
          eligibleClasses.push(target.id);
      }
      return eligibleClasses.length
        ? [
            ...actions,
            'change_class',
            ...eligibleClasses.map((id) => `change_class:${id}`),
          ]
        : actions;
    },
    perform: async (ctx, entryId, action, actor) =>
      retryOnConflict(() =>
        db.transaction(async (tx): Promise<EntryAdminActionResult> => {
          const [initial] = await tx
            .select()
            .from(entries)
            .where(
              and(
                eq(entries.organizationId, ctx.organizationId),
                eq(entries.id, entryId),
              ),
            )
            .limit(1);
          if (!initial) return { status: 'not_found' };
          // Lock order: event (share) first, then invoice, then entry rows.
          await lockWritableEvent(tx, ctx.organizationId, initial.eventId);
          let entry = initial;
          if (
            action.kind === 'change_class' ||
            action.kind === 'adjust_amount'
          ) {
            // Lock order: invoice before entry rows, as in refunds and transitions.
            await lockInvoiceOfGroup(
              tx,
              ctx.organizationId,
              initial.registrationGroupId,
            );
            const groupEntries = await tx
              .select()
              .from(entries)
              .where(
                and(
                  eq(entries.organizationId, ctx.organizationId),
                  eq(entries.registrationGroupId, initial.registrationGroupId),
                ),
              )
              .orderBy(asc(entries.id))
              .for('update');
            const current = groupEntries.find((item) => item.id === entryId);
            if (!current) return { status: 'not_found' };
            entry = current;
          } else {
            const [current] = await tx
              .select()
              .from(entries)
              .where(
                and(
                  eq(entries.organizationId, ctx.organizationId),
                  eq(entries.id, entryId),
                ),
              )
              .for('update')
              .limit(1);
            if (!current) return { status: 'not_found' };
            entry = current;
          }
          if (action.kind === 'note') {
            if (entry.deletedAt) return { status: 'not_found' };
            await tx.insert(entryNotes).values({
              organizationId: ctx.organizationId,
              entryId,
              visibility: action.visibility,
              body: action.text.trim(),
              actor,
            });
            return { status: 'updated' };
          }
          if (action.expectedVersion !== entry.revision)
            return { status: 'conflict', reason: 'stale' };
          if (action.kind === 'delete') {
            if (entry.deletedAt) return { status: 'not_found' };
            const deleted = true;
            await tx
              .update(entries)
              .set({
                deletedAt: deleted ? new Date() : null,
                deletionReason: deleted ? action.reason.trim() : null,
                revision: entry.revision + 1,
              })
              .where(
                and(
                  eq(entries.organizationId, ctx.organizationId),
                  eq(entries.id, entryId),
                  eq(entries.revision, entry.revision),
                ),
              );
            await tx.insert(entryAdminActionAuditEvents).values({
              organizationId: ctx.organizationId,
              entryId,
              action: 'deleted',
              beforeValue: { deletedAt: null },
              afterValue: { deletedAt: true },
              actor,
              reason: action.reason.trim(),
            });
            await reconcileParticipantMemory(tx, ctx.organizationId, {
              entryId,
            });
            return { status: 'updated' };
          }
          if (entry.deletedAt) return { status: 'not_found' };
          if (action.kind === 'change_class')
            return changeClass(tx, ctx.organizationId, entry, action, actor);
          return adjustAmount(tx, ctx.organizationId, entry, action, actor);
        }),
      ),
  };
}

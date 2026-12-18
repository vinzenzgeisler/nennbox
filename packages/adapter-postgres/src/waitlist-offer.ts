import { entryStatusCategory } from './entry-status-category.js';
import { entryHoldsClassSeat } from './entry-occupancy.js';
import { and, asc, eq, isNull, sql } from 'drizzle-orm';
import {
  confirmationDeadline,
  organizationId as brandOrganizationId,
  type RequestContext,
} from '@nennbox/core';
import type { TransactionDatabase } from './database.js';
import { entries } from './schema/entries.js';
import { eventClasses } from './schema/organization.js';
import { eventWaitlistSettings } from './schema/start-numbers.js';
import { queueEntryNotification } from './participants/notifications/participant-notification-mail.js';

export async function offerWaitlistSeat(args: {
  tx: TransactionDatabase;
  ctx: RequestContext;
  eventId: string;
  classId: string;
  now?: Date;
  automatic?: boolean;
}): Promise<{ entryId: string; position: number; deadline: Date } | null> {
  const { tx, ctx, eventId, classId, automatic = true } = args;
  const now = args.now ?? new Date();
  const [eventClass] = await tx
    .select()
    .from(eventClasses)
    .where(
      and(
        eq(eventClasses.organizationId, ctx.organizationId),
        eq(eventClasses.eventId, eventId),
        eq(eventClasses.id, classId),
      ),
    )
    .for('update')
    .limit(1);
  if (!eventClass) return null;
  const [settings] = await tx
    .select()
    .from(eventWaitlistSettings)
    .where(
      and(
        eq(eventWaitlistSettings.organizationId, ctx.organizationId),
        eq(eventWaitlistSettings.eventId, eventId),
      ),
    )
    .limit(1);
  if (automatic && !settings?.automaticPromotion) return null;
  const [occupancy] = await tx
    .select({ count: sql<number>`count(*)::int` })
    .from(entries)
    .where(
      and(
        eq(entries.organizationId, ctx.organizationId),
        eq(entries.eventId, eventId),
        eq(entries.classId, classId),
        isNull(entries.deletedAt),
        entryHoldsClassSeat(now),
      ),
    );
  if (
    eventClass.maxParticipants !== null &&
    Number(occupancy?.count ?? 0) >= eventClass.maxParticipants
  )
    return null;
  const [next] = await tx
    .select()
    .from(entries)
    .where(
      and(
        eq(entries.organizationId, ctx.organizationId),
        eq(entries.eventId, eventId),
        eq(entries.classId, classId),
        eq(entryStatusCategory(), 'waitlisted'),
        isNull(entries.deletedAt),
        isNull(entries.waitlistOfferSentAt),
      ),
    )
    .orderBy(
      asc(entries.waitlistPosition),
      asc(entries.createdAt),
      asc(entries.id),
    )
    .for('update')
    .limit(1);
  if (!next) return null;
  const deadline = confirmationDeadline(now, settings?.confirmationHours ?? 48);
  await tx
    .update(entries)
    .set({ waitlistOfferSentAt: now, waitlistConfirmationDeadline: deadline })
    .where(
      and(
        eq(entries.organizationId, ctx.organizationId),
        eq(entries.id, next.id),
      ),
    );
  await queueEntryNotification(tx, ctx.organizationId, next.id, {
    templateKey: 'waitlist-promoted',
    idempotencyKey: `waitlist-offer:${next.id}:${deadline.toISOString()}`,
  });
  return { entryId: next.id, position: next.waitlistPosition ?? 0, deadline };
}

export async function advanceExpiredWaitlistOffers(
  db: import('./database.js').Database,
  organizationId: string,
  now = new Date(),
): Promise<number> {
  const due = await db
    .select({ eventId: entries.eventId, classId: entries.classId })
    .from(entries)
    .where(
      and(
        eq(entries.organizationId, organizationId),
        eq(entryStatusCategory(), 'waitlisted'),
        sql`${entries.waitlistConfirmationDeadline} <= ${now}`,
        sql`${entries.waitlistConfirmationDeadline} is not null`,
        isNull(entries.deletedAt),
      ),
    );
  const groups = [
    ...new Map(
      due.map((row) => [`${row.eventId}:${row.classId}`, row]),
    ).values(),
  ];
  let advanced = 0;
  for (const group of groups) {
    await db.transaction(async (tx) => {
      const [eventClass] = await tx
        .select()
        .from(eventClasses)
        .where(
          and(
            eq(eventClasses.organizationId, organizationId),
            eq(eventClasses.eventId, group.eventId),
            eq(eventClasses.id, group.classId),
          ),
        )
        .for('update')
        .limit(1);
      if (!eventClass) return;
      const expired = await tx
        .select({ id: entries.id })
        .from(entries)
        .where(
          and(
            eq(entries.organizationId, organizationId),
            eq(entries.eventId, group.eventId),
            eq(entries.classId, group.classId),
            eq(entryStatusCategory(), 'waitlisted'),
            sql`${entries.waitlistConfirmationDeadline} <= ${now}`,
            isNull(entries.deletedAt),
          ),
        )
        .orderBy(asc(entries.waitlistPosition), asc(entries.id));
      const [tail] = await tx
        .select({
          position: sql<number>`coalesce(max(${entries.waitlistPosition}), 0)::int`,
        })
        .from(entries)
        .where(
          and(
            eq(entries.organizationId, organizationId),
            eq(entries.eventId, group.eventId),
            eq(entries.classId, group.classId),
            eq(entryStatusCategory(), 'waitlisted'),
            isNull(entries.deletedAt),
          ),
        );
      let nextPosition = Number(tail?.position ?? 0) + 1;
      for (const expiredEntry of expired) {
        await tx
          .update(entries)
          .set({
            waitlistPosition: nextPosition++,
            waitlistConfirmationDeadline: null,
          })
          .where(
            and(
              eq(entries.organizationId, organizationId),
              eq(entries.id, expiredEntry.id),
            ),
          );
      }
      const context = {
        organizationId: brandOrganizationId(organizationId),
        correlationId: `waitlist-deadline:${group.eventId}:${group.classId}`,
        deploymentMode: 'community' as const,
        permissions: new Set<string>(),
        capabilities: new Set<string>(),
      };
      const offer = await offerWaitlistSeat({
        tx,
        ctx: context,
        eventId: group.eventId,
        classId: group.classId,
        now,
        automatic: true,
      });
      if (offer) advanced += 1;
    });
  }
  return advanced;
}

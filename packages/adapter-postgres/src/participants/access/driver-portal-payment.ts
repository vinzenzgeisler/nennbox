import { and, eq, asc, isNull } from 'drizzle-orm';
import type { RequestContext } from '@nennbox/core';
import type { Database } from '../../database.js';
import type { createDriverPortalAccess } from './driver-portal-access.js';
import { invoices, invoicePayments } from '../../schema/billing.js';
import { entries } from '../../schema/entries.js';
import { entryStatusCategory } from '../../entry-status-category.js';

/** Resolve all ownership from the verified portal session, never a caller's invoice/group ID. */
export function createDriverPortalPayment(
  db: Database,
  session: ReturnType<typeof createDriverPortalAccess>['session'],
) {
  return {
    async paymentReceipts(ctx: RequestContext, token: string) {
      const access = await session(ctx, token);
      if (!access) return null;
      const rows = await db
        .select({
          id: invoicePayments.id,
          amountCents: invoicePayments.amountCents,
          currency: invoices.currency,
          method: invoicePayments.method,
          occurredAt: invoicePayments.occurredAt,
        })
        .from(invoicePayments)
        .innerJoin(
          invoices,
          and(
            eq(invoices.organizationId, invoicePayments.organizationId),
            eq(invoices.id, invoicePayments.invoiceId),
          ),
        )
        .where(
          and(
            eq(invoices.organizationId, ctx.organizationId),
            eq(invoices.eventId, access.eventId),
            eq(invoices.registrationGroupId, access.groupId),
          ),
        )
        .orderBy(asc(invoicePayments.occurredAt), asc(invoicePayments.id));
      return rows.map((row) => ({
        ...row,
        occurredAt: row.occurredAt.toISOString(),
      }));
    },
    async waitlistOffers(ctx: RequestContext, token: string) {
      const access = await session(ctx, token);
      if (!access) return null;
      const rows = await db
        .select({
          entryId: entries.id,
          offeredAt: entries.waitlistOfferSentAt,
          deadline: entries.waitlistConfirmationDeadline,
        })
        .from(entries)
        .where(
          and(
            eq(entries.organizationId, ctx.organizationId),
            eq(entries.eventId, access.eventId),
            eq(entries.registrationGroupId, access.groupId),
            eq(entryStatusCategory(), 'waitlisted'),
            isNull(entries.deletedAt),
          ),
        );
      return rows
        .filter((row) => row.offeredAt && row.deadline)
        .map((row) => ({
          entryId: row.entryId,
          offeredAt: row.offeredAt!.toISOString(),
          deadline: row.deadline!.toISOString(),
        }));
    },
  };
}

import { and, eq, isNull, sql } from 'drizzle-orm';
import {
  resolveCanonicalOrigin,
  type CanonicalOrigin,
  type RequestContext,
} from '@nennbox/core';
import { entryStatusCategory } from './entry-status-category.js';
import { createPersonalLinkToken } from './personal-link-token.js';
import { driverPortalLinks } from './schema/driver-portal.js';
import { registrationGroups, entries, people } from './schema/entries.js';
import { events } from './schema/organization.js';
import { enqueueMailOutbox } from './mail-outbox.js';
import {
  isArchiveReadOnlyError,
  lockEventShared,
} from './event-write-guard.js';
import type { Database } from './database.js';

const LINK_TTL = 30 * 60_000;

/**
 * Public, unauthenticated link request. Archived events behave exactly like
 * unknown registrations (no write, no mail), so the answer reveals nothing.
 */
export async function requestDriverPortalLink(
  db: Database,
  canonicalOrigin: CanonicalOrigin,
  ctx: RequestContext,
  eventSlug: string,
  email: string,
  locale: 'de' | 'en',
) {
  const origin = await resolveCanonicalOrigin(canonicalOrigin, ctx);
  if (!origin) return;
  const targets = await db
    .select({
      groupId: registrationGroups.id,
      eventId: events.id,
      eventName: events.name,
      eventSlug: events.slug,
      eventStatus: events.status,
      firstName: people.firstName,
      contactEmail: registrationGroups.contactEmail,
    })
    .from(registrationGroups)
    .innerJoin(
      events,
      and(
        eq(events.organizationId, registrationGroups.organizationId),
        eq(events.id, registrationGroups.eventId),
      ),
    )
    .innerJoin(
      people,
      and(
        eq(people.organizationId, registrationGroups.organizationId),
        eq(people.id, registrationGroups.personId),
      ),
    )
    .innerJoin(
      entries,
      and(
        eq(entries.organizationId, registrationGroups.organizationId),
        eq(entries.registrationGroupId, registrationGroups.id),
      ),
    )
    .where(
      and(
        eq(registrationGroups.organizationId, ctx.organizationId),
        eq(events.slug, eventSlug),
        sql`lower(trim(${registrationGroups.contactEmail})) = ${email.trim().toLowerCase()}`,
        eq(entries.verificationStatus, 'verified'),
        sql`${entryStatusCategory()} <> 'withdrawn'`,
        isNull(entries.deletedAt),
      ),
    )
    .groupBy(registrationGroups.id, events.id, people.id)
    .limit(10);
  // Archived events behave exactly like unknown registrations: no link, no
  // mail and no write at all, so the answer reveals nothing (no oracle).
  for (const target of targets.filter((t) => t.eventStatus !== 'archived'))
    await db
      .transaction(async (tx) => {
        // Lock order: event (share) first. An archive that won the race
        // after the read above is treated like an archived event as well.
        if (
          (await lockEventShared(tx, ctx.organizationId, target.eventId)) !==
          'writable'
        )
          return;
        const now = new Date();
        const { token, tokenHash, expiresAt } = createPersonalLinkToken(
          LINK_TTL,
          now,
        );
        await tx
          .update(driverPortalLinks)
          .set({ revokedAt: now })
          .where(
            and(
              eq(driverPortalLinks.organizationId, ctx.organizationId),
              eq(driverPortalLinks.registrationGroupId, target.groupId),
              isNull(driverPortalLinks.consumedAt),
              isNull(driverPortalLinks.revokedAt),
            ),
          );
        const [link] = await tx
          .insert(driverPortalLinks)
          .values({
            organizationId: ctx.organizationId,
            eventId: target.eventId,
            registrationGroupId: target.groupId,
            tokenHash,
            expiresAt,
          })
          .returning({ id: driverPortalLinks.id });
        const linkUrl = new URL(
          `/events/${encodeURIComponent(target.eventSlug)}/my-entry#token=${encodeURIComponent(token)}`,
          origin,
        ).toString();
        await enqueueMailOutbox(
          db,
          ctx.organizationId,
          {
            eventId: target.eventId,
            registrationGroupId: target.groupId,
            templateKey: 'driver-portal-link',
            templateVersion: 1,
            locale,
            recipient: target.contactEmail!,
            idempotencyKey: `driver-portal-link:${link!.id}`,
            variables: {
              recipientName: target.firstName,
              eventName: target.eventName,
              linkUrl,
            },
          },
          tx,
        );
      })
      .catch((error: unknown) => {
        if (!isArchiveReadOnlyError(error)) throw error;
      });
}

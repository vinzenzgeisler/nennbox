import type { ParticipantLocale } from '@nennbox/contracts';
import { and, eq, isNull, sql } from 'drizzle-orm';
import {
  resolveCanonicalOrigin,
  type CanonicalOrigin,
  type RequestContext,
} from '@nennbox/core';
import { entryStatusCategory } from './entry-status-category.js';
import {
  mintParticipantMailLink,
  participantLinkVariables,
} from './participant-access-token.js';
import { participantMailTokens } from './schema/participant-access.js';
import { registrationGroups, entries, people } from './schema/entries.js';
import { events } from './schema/organization.js';
import { enqueueMailOutbox } from './mail-outbox.js';
import {
  isArchiveReadOnlyError,
  lockEventShared,
} from './guards/event-write-guard.js';
import type { Database } from './database.js';

/**
 * Public, unauthenticated link request. Archived events behave exactly like
 * unknown registrations (no write, no mail), so the answer reveals nothing.
 * The mailed link is a personal participant link (#291): valid for 30 days,
 * redeemable repeatedly, and older links stay valid alongside it.
 */
export async function requestDriverPortalLink(
  db: Database,
  canonicalOrigin: CanonicalOrigin,
  ctx: RequestContext,
  eventSlug: string,
  email: string,
  locale: ParticipantLocale,
) {
  // The worker binds the relative link to this origin when it renders the mail.
  if (!(await resolveCanonicalOrigin(canonicalOrigin, ctx))) return;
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
        // Serialize the budget check with requests, resends and notification
        // mints. Event → group matches the shared credential lock order.
        await tx
          .select({ id: registrationGroups.id })
          .from(registrationGroups)
          .where(
            and(
              eq(registrationGroups.organizationId, ctx.organizationId),
              eq(registrationGroups.id, target.groupId),
            ),
          )
          .for('no key update');
        // One fresh link per minute and group: a spammed request never floods
        // the mailbox. The answer stays uniform either way.
        const [recent] = await tx
          .select({ id: participantMailTokens.id })
          .from(participantMailTokens)
          .where(
            and(
              eq(participantMailTokens.organizationId, ctx.organizationId),
              eq(participantMailTokens.registrationGroupId, target.groupId),
              // A revoked link (sign-out everywhere, office revocation) does not
              // count: its owner has no working link and must get a new one.
              isNull(participantMailTokens.revokedAt),
              sql`${participantMailTokens.createdAt} > now() - interval '1 minute'`,
            ),
          )
          .limit(1);
        if (recent) return;
        const minted = await mintParticipantMailLink(tx, {
          organizationId: ctx.organizationId,
          eventId: target.eventId,
          registrationGroupId: target.groupId,
          recipient: target.contactEmail,
        });
        if (!minted?.tokenId) return;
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
            // The minted token keys the outbox entry: re-enqueueing the same
            // logical mail dedupes instead of double-mailing a retry.
            idempotencyKey: `driver-portal-link:${minted.tokenId}`,
            variables: {
              recipientName: target.firstName,
              eventName: target.eventName,
              ...participantLinkVariables(minted, 'linkUrl', minted.path),
            },
          },
          tx,
        );
      })
      .catch((error: unknown) => {
        if (!isArchiveReadOnlyError(error)) throw error;
      });
}

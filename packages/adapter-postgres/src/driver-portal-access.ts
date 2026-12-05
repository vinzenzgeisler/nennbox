import { entryStatusCategory } from './entry-status-category.js';
import { and, eq, isNull, sql } from 'drizzle-orm';
import { type CanonicalOrigin, type RequestContext } from '@nennbox/core';
import {
  createPersonalLinkToken,
  hashPersonalLinkToken,
} from './personal-link-token.js';
import {
  driverPortalAuditEvents,
  driverPortalLinks,
  driverPortalSessions,
} from './schema/driver-portal.js';
import { entries } from './schema/entries.js';
import type { Database } from './database.js';
import { requestDriverPortalLink } from './driver-portal-request.js';
import {
  isArchiveReadOnlyError,
  lockEventShared,
} from './event-write-guard.js';
const SESSION_TTL = 60 * 60_000;
export function createDriverPortalAccess(
  db: Database,
  canonicalOrigin: CanonicalOrigin,
) {
  const tokenSession = async (
    ctx: RequestContext,
    token: string,
    activeOnly: boolean,
  ) => {
    if (!/^[A-Za-z0-9_-]{40,64}$/.test(token)) return null;
    const [row] = await db
      .select({
        groupId: driverPortalSessions.registrationGroupId,
        participantEmail: sql<
          string | null
        >`(select coalesce(g.contact_email,(select p.email from person p where p.organization_id=g.organization_id and p.id=g.person_id)) from registration_group g where g.organization_id=${driverPortalSessions.organizationId} and g.event_id=${driverPortalSessions.eventId} and g.id=${driverPortalSessions.registrationGroupId})`,
        healthErasureOnly: driverPortalSessions.healthErasureOnly,
        eventId: driverPortalSessions.eventId,
      })
      .from(driverPortalSessions)
      .where(
        and(
          eq(driverPortalSessions.organizationId, ctx.organizationId),
          eq(driverPortalSessions.tokenHash, hashPersonalLinkToken(token)),
          isNull(driverPortalSessions.revokedAt),
          activeOnly
            ? eq(driverPortalSessions.healthErasureOnly, false)
            : undefined,
          sql`${driverPortalSessions.expiresAt} > now()`,
          activeOnly
            ? sql`exists (select 1 from entry e join entry_workflow_revision r on r.organization_id=e.organization_id and r.id=e.workflow_revision_id where e.organization_id=${driverPortalSessions.organizationId} and e.event_id=${driverPortalSessions.eventId} and e.registration_group_id=${driverPortalSessions.registrationGroupId} and e.deleted_at is null and ${entryStatusCategory(sql`e.organization_id`, sql`e.workflow_revision_id`, sql`e.acceptance_status`)} <> 'withdrawn')`
            : undefined,
        ),
      )
      .limit(1);
    return row ?? null;
  };
  const session = (ctx: RequestContext, token: string) =>
    tokenSession(ctx, token, true);
  const owned = async (
    ctx: RequestContext,
    token: string,
    entryId: string,
    activeOnly: boolean,
  ) => {
    const access = await tokenSession(ctx, token, activeOnly);
    if (!access) return null;
    const [entry] = await db
      .select({
        id: entries.id,
        eventId: entries.eventId,
        groupId: entries.registrationGroupId,
        status: entries.acceptanceStatus,
        statusCategory: entryStatusCategory(),
      })
      .from(entries)
      .where(
        and(
          eq(entries.organizationId, ctx.organizationId),
          eq(entries.eventId, access.eventId),
          eq(entries.registrationGroupId, access.groupId),
          eq(entries.id, entryId),
          isNull(entries.deletedAt),
        ),
      )
      .limit(1);
    return entry ?? null;
  };
  return {
    session,
    healthErasureSession: async (ctx: RequestContext, token: string) => {
      const access = await tokenSession(ctx, token, false);
      return access?.healthErasureOnly ? access : null;
    },
    ownsEntry: (ctx: RequestContext, token: string, entryId: string) =>
      owned(ctx, token, entryId, true),
    // Withdrawal denies ordinary portal access; this scope only authorizes erasure.
    ownsHealthEntry: (ctx: RequestContext, token: string, entryId: string) =>
      owned(ctx, token, entryId, false),
    /** Revokes the presented session of this tenant and records it; unknown or already dead tokens are a no-op. */
    async logout(ctx: RequestContext, token: string) {
      if (!/^[A-Za-z0-9_-]{40,64}$/.test(token)) return false;
      return db.transaction(async (tx) => {
        const [row] = await tx
          .update(driverPortalSessions)
          .set({ revokedAt: new Date() })
          .where(
            and(
              eq(driverPortalSessions.organizationId, ctx.organizationId),
              eq(driverPortalSessions.tokenHash, hashPersonalLinkToken(token)),
              isNull(driverPortalSessions.revokedAt),
              sql`${driverPortalSessions.expiresAt} > now()`,
            ),
          )
          .returning({
            id: driverPortalSessions.id,
            eventId: driverPortalSessions.eventId,
            groupId: driverPortalSessions.registrationGroupId,
          });
        if (!row) return false;
        await tx.insert(driverPortalAuditEvents).values({
          organizationId: ctx.organizationId,
          eventId: row.eventId,
          registrationGroupId: row.groupId,
          sessionId: row.id,
          action: 'logout',
        });
        return true;
      });
    },
    request: (
      ctx: RequestContext,
      eventSlug: string,
      email: string,
      locale: 'de' | 'en',
    ) =>
      requestDriverPortalLink(
        db,
        canonicalOrigin,
        ctx,
        eventSlug,
        email,
        locale,
      ),
    async redeem(ctx: RequestContext, token: string) {
      if (!/^[A-Za-z0-9_-]{40,64}$/.test(token)) return null;
      return db
        .transaction(async (tx) => {
          // Archived events never open a portal session. Check before any write and
          // answer like an unknown link; the link is left untouched.
          const [pending] = await tx
            .select({ eventId: driverPortalLinks.eventId })
            .from(driverPortalLinks)
            .where(
              and(
                eq(driverPortalLinks.organizationId, ctx.organizationId),
                eq(driverPortalLinks.tokenHash, hashPersonalLinkToken(token)),
                isNull(driverPortalLinks.consumedAt),
                isNull(driverPortalLinks.revokedAt),
                sql`${driverPortalLinks.expiresAt} > now()`,
              ),
            )
            .limit(1);
          if (!pending) return null;
          if (
            (await lockEventShared(tx, ctx.organizationId, pending.eventId)) !==
            'writable'
          )
            return null;
          const [link] = await tx
            .update(driverPortalLinks)
            .set({ consumedAt: new Date() })
            .where(
              and(
                eq(driverPortalLinks.organizationId, ctx.organizationId),
                eq(driverPortalLinks.tokenHash, hashPersonalLinkToken(token)),
                isNull(driverPortalLinks.consumedAt),
                isNull(driverPortalLinks.revokedAt),
                sql`${driverPortalLinks.expiresAt} > now()`,
              ),
            )
            .returning({
              eventId: driverPortalLinks.eventId,
              groupId: driverPortalLinks.registrationGroupId,
            });
          if (!link) return null;
          const active = await tx.execute(
            sql`select 1 from entry e join entry_workflow_revision r on r.organization_id=e.organization_id and r.id=e.workflow_revision_id where e.organization_id=${ctx.organizationId} and e.event_id=${link.eventId} and e.registration_group_id=${link.groupId} and e.deleted_at is null and ${entryStatusCategory(sql`e.organization_id`, sql`e.workflow_revision_id`, sql`e.acceptance_status`)} <> 'withdrawn' limit 1`,
          );
          if (!(active as unknown as { rows: unknown[] }).rows.length)
            return null;
          const sessionToken = createPersonalLinkToken(SESSION_TTL);
          await tx.insert(driverPortalSessions).values({
            organizationId: ctx.organizationId,
            eventId: link.eventId,
            registrationGroupId: link.groupId,
            tokenHash: sessionToken.tokenHash,
            expiresAt: sessionToken.expiresAt,
          });
          return sessionToken.token;
        })
        .catch((error: unknown) => {
          if (isArchiveReadOnlyError(error)) return null;
          throw error;
        });
    },
  };
}

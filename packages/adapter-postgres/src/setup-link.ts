import { randomUUID } from 'node:crypto';
import { and, eq } from 'drizzle-orm';
import {
  resolveCanonicalOrigin,
  type CanonicalOrigin,
  type RequestContext,
} from '@nennbox/core';
import type { Database } from './database.js';
import { userIdentities } from './schema/organization.js';
import { teamGuards } from './team-support.js';
import { createPostgresRegistrationRateLimiter } from './registration-rate-limits.js';
import { enqueueMailOutbox } from './mail-outbox.js';

/** No client-controlled recipient or URL; the mail contains no authentication token. */
export function createSetupLinkSender(db: Database, origin: CanonicalOrigin) {
  const limiter = createPostgresRegistrationRateLimiter(db);
  return async (ctx: RequestContext): Promise<number> => {
    const budget = await limiter.consume(
      `${ctx.organizationId}:${ctx.subject?.issuer}:${ctx.subject?.subject}`,
      [{ key: 'setup-link', limit: 1, windowMs: 60_000 }],
    );
    if (!budget.allowed) return 429;
    return db.transaction(async (tx) => {
      await teamGuards().admin(tx, ctx);
      const [identity] = await tx
        .select()
        .from(userIdentities)
        .where(
          and(
            eq(userIdentities.issuer, ctx.subject!.issuer),
            eq(userIdentities.subject, ctx.subject!.subject),
          ),
        );
      const canonical = await resolveCanonicalOrigin(origin, ctx);
      if (!canonical || !identity?.emailVerified || !identity.email) return 503;
      await enqueueMailOutbox(
        db,
        ctx.organizationId,
        {
          templateKey: 'message-campaign',
          templateVersion: 1,
          locale: 'de',
          recipient: identity.email,
          idempotencyKey: `setup-link:${randomUUID()}`,
          variables: {
            subject: 'NENNBOX am Computer einrichten',
            body: `Öffne NENNBOX am Computer, um deinen Verein und die Veranstaltung einzurichten:\n\n${new URL('/app', canonical).href}\n\nMelde dich dort mit deinem bestehenden Zugang an.`,
          },
        },
        tx,
      );
      return 204;
    });
  };
}

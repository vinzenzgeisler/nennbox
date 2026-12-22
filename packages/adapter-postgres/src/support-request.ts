import { randomUUID } from 'node:crypto';
import { and, eq } from 'drizzle-orm';
import type { RequestContext } from '@nennbox/core';
import type { Database } from './database.js';
import {
  organizationMemberships,
  userIdentities,
} from './schema/organization.js';
import { enqueueMailOutbox } from './mail-outbox.js';
import { createPostgresRegistrationRateLimiter } from './registration-rate-limits.js';

/** Fixed destination, verified account email as reply-to, atomic outbox + job. */
export function createSupportRequestSender(db: Database, recipient: string) {
  const limiter = createPostgresRegistrationRateLimiter(db);
  return async (
    ctx: RequestContext,
    input: { subject: string; message: string },
  ): Promise<202 | 403 | 429 | 503> => {
    if (!ctx.subject || !ctx.permissions.has('organization:read')) return 403;
    const budget = await limiter.consume(
      [ctx.organizationId, ctx.subject.issuer, ctx.subject.subject].join(':'),
      [{ key: 'support-request', limit: 3, windowMs: 60_000 }],
    );
    if (!budget.allowed) return 429;
    return db.transaction(async (tx) => {
      const [identity] = await tx
        .select({
          email: userIdentities.email,
          verified: userIdentities.emailVerified,
        })
        .from(userIdentities)
        .innerJoin(
          organizationMemberships,
          eq(organizationMemberships.userIdentityId, userIdentities.id),
        )
        .where(
          and(
            eq(userIdentities.issuer, ctx.subject!.issuer),
            eq(userIdentities.subject, ctx.subject!.subject),
            eq(organizationMemberships.organizationId, ctx.organizationId),
            eq(organizationMemberships.status, 'active'),
          ),
        );
      if (!identity) return 403;
      if (
        !identity.verified ||
        !identity.email ||
        !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(identity.email)
      )
        return 503;
      await enqueueMailOutbox(
        db,
        ctx.organizationId,
        {
          templateKey: 'support-request',
          templateVersion: 1,
          locale: 'de',
          recipient,
          idempotencyKey: 'support-request:' + randomUUID(),
          correlationId: ctx.correlationId,
          variables: {
            subject: 'NENNBOX Support: ' + input.subject,
            body:
              'Organisation: ' +
              ctx.organizationId +
              '\nAntwort an: ' +
              identity.email +
              '\n\n' +
              input.message,
            replyTo: identity.email,
          },
        },
        tx,
      );
      return 202;
    });
  };
}

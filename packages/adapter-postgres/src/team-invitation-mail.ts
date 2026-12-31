import { createHash } from 'node:crypto';
import { eq } from 'drizzle-orm';
import {
  resolveCanonicalOrigin,
  type CanonicalOrigin,
  type RequestContext,
} from '@nennbox/core';
import type { Database, TransactionDatabase } from './database.js';
import { loadMailBranding } from './mail-branding.js';
import { deriveTeamInvitationToken } from './team-token.js';
import { teamFailure as fail } from './team-support.js';
import { invitationEventNames } from './team-event-scope.js';
import { teamInvitations } from './team-schema.js';
import { organizations } from './schema/organization.js';
import { enqueueMailOutbox } from './mail-outbox.js';

export async function sendTeamInvitation(
  db: Database,
  tx: TransactionDatabase,
  ctx: RequestContext,
  invitation: typeof teamInvitations.$inferSelect,
  nonce: string,
  options: { canonicalOrigin?: CanonicalOrigin; tokenKey?: string },
) {
  const token = deriveTeamInvitationToken(options.tokenKey, nonce);
  const origin =
    options.canonicalOrigin &&
    (await resolveCanonicalOrigin(options.canonicalOrigin, ctx));
  if (!origin) return fail('not_configured');
  const branding = await loadMailBranding(tx, ctx.organizationId, null);
  const [organization] = await tx
    .select({ locale: organizations.locale })
    .from(organizations)
    .where(eq(organizations.id, ctx.organizationId));
  const eventNames = await invitationEventNames(
    tx,
    ctx.organizationId,
    invitation.id,
  );
  await enqueueMailOutbox(
    db,
    ctx.organizationId,
    {
      templateKey: 'team-invitation',
      templateVersion: 1,
      locale: organization?.locale === 'en' ? 'en' : 'de',
      recipient: invitation.email,
      idempotencyKey: `team:${invitation.id}:${createHash('sha256').update(token).digest('hex')}`,
      variables: {
        invitationNonce: nonce,
        role: invitation.role,
        organizationName: branding.name ?? 'NENNBOX',
        invitedBy: invitation.invitedByLabel ?? '',
        expiresAt: invitation.expiresAt.toISOString(),
        eventNames: eventNames.join('\n'),
      },
    },
    tx,
  );
}

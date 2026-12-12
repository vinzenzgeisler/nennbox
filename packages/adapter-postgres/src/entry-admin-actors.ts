import { and, eq, inArray } from 'drizzle-orm';
import {
  organizationMemberships,
  userIdentities,
} from './schema/organization.js';
import type { Database } from './database.js';
import type { RequestContext } from '@nennbox/core';

const actorPattern = /^(.+)[#|]([^#|]+)$/;

/** Replaces stored `issuer#subject` actors with the member's display name when one is known. */
export async function resolveActorNames(
  db: Pick<Database, 'select'>,
  ctx: RequestContext,
  history: Map<string, Array<{ actor: string }>>,
) {
  const subjects = new Set<string>();
  for (const list of history.values())
    for (const item of list) {
      const match = actorPattern.exec(item.actor);
      if (match) subjects.add(match[2]!);
    }
  if (!subjects.size) return;
  const members = await db
    .select({
      issuer: userIdentities.issuer,
      subject: userIdentities.subject,
      displayName: userIdentities.displayName,
      email: userIdentities.email,
    })
    .from(userIdentities)
    .innerJoin(
      organizationMemberships,
      and(
        eq(organizationMemberships.userIdentityId, userIdentities.id),
        eq(organizationMemberships.organizationId, ctx.organizationId),
      ),
    )
    .where(inArray(userIdentities.subject, [...subjects]));
  const names = new Map<string, string>(
    members.flatMap((member) => {
      const name = member.displayName?.trim() || member.email?.trim();
      return name
        ? [
            [`${member.issuer}#${member.subject}`, name] as const,
            [`${member.issuer}|${member.subject}`, name] as const,
          ]
        : [];
    }),
  );
  for (const list of history.values())
    for (const item of list) item.actor = names.get(item.actor) ?? item.actor;
}

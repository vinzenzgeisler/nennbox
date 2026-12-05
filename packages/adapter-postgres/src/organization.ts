import type { Database } from './database.js';

import type {
  OrganizationRepository,
  OrganizationPatch,
  Organization,
} from '@nennbox/core';

import { sql } from 'drizzle-orm';

import { organizationAudit, organizations } from './schema/organization.js';

import { organizationId } from '@nennbox/core';

import { eq } from 'drizzle-orm';

export async function ensureCommunityOrganization(
  db: Database,
  config: { slug: string; name: string; timezone: string; locale: string },
): Promise<Organization> {
  return db.transaction(async (tx) => {
    await tx.execute(
      // legacy identifier, intentionally unchanged (#99)
      sql`select pg_advisory_xact_lock(hashtext('nennbox.community.bootstrap'))`,
    );
    const rows = await tx.select().from(organizations);
    if (rows.length > 1)
      throw new Error('Community deployment requires exactly one organization');
    if (rows.length === 1) {
      if (rows[0]!.slug !== config.slug)
        throw new Error(
          'Community organization slug does not match configuration',
        );
      return mapOrg(rows[0]!);
    }
    const [row] = await tx
      .insert(organizations)
      .values({ ...config })
      .returning();
    return mapOrg(row!);
  });
}

function mapOrg(r: typeof organizations.$inferSelect): Organization {
  return {
    id: organizationId(r.id),
    slug: r.slug,
    name: r.name,
    status: r.status as 'active' | 'disabled',
    contactEmail: r.contactEmail,
    websiteUrl: r.websiteUrl,
    address: r.address,
    imprintUrl: r.imprintUrl,
    privacyUrl: r.privacyUrl,
    timezone: r.timezone,
    locale: r.locale,
    currency: r.currency,
  };
}

export function createOrganizationRepository(
  db: Database,
): OrganizationRepository {
  return {
    getById: async (ctx) => {
      const [r] = await db
        .select()
        .from(organizations)
        .where(eq(organizations.id, ctx.organizationId));
      return r ? mapOrg(r) : null;
    },
    update: async (ctx, patch: OrganizationPatch) =>
      db.transaction(async (tx) => {
        const [before] = await tx
          .select()
          .from(organizations)
          .where(eq(organizations.id, ctx.organizationId))
          .for('update');
        if (!before) return null;
        const changes = {
          ...('contactEmail' in patch
            ? { contactEmail: patch.contactEmail }
            : {}),
          ...('websiteUrl' in patch ? { websiteUrl: patch.websiteUrl } : {}),
          ...('address' in patch ? { address: patch.address } : {}),
          ...('imprintUrl' in patch ? { imprintUrl: patch.imprintUrl } : {}),
          ...('privacyUrl' in patch ? { privacyUrl: patch.privacyUrl } : {}),
          ...('name' in patch ? { name: patch.name } : {}),
          ...('timezone' in patch ? { timezone: patch.timezone } : {}),
          ...('locale' in patch ? { locale: patch.locale } : {}),
          ...('currency' in patch ? { currency: patch.currency } : {}),
        };
        const [r] = await tx
          .update(organizations)
          .set({ ...changes, updatedAt: new Date() })
          .where(eq(organizations.id, ctx.organizationId))
          .returning();
        // Audit only what really changed, so a no-op save leaves no trace.
        const changed = (
          Object.keys(changes) as (keyof typeof changes)[]
        ).filter((key) => (before[key] ?? null) !== (changes[key] ?? null));
        if (r && changed.length > 0)
          await tx.insert(organizationAudit).values({
            organizationId: ctx.organizationId,
            actor: ctx.subject
              ? `${ctx.subject.issuer}|${ctx.subject.subject}`
              : 'unknown',
            beforeValues: Object.fromEntries(
              changed.map((key) => [key, before[key] ?? null]),
            ),
            afterValues: Object.fromEntries(
              changed.map((key) => [key, changes[key] ?? null]),
            ),
          });
        return r ? mapOrg(r) : null;
      }),
  };
}

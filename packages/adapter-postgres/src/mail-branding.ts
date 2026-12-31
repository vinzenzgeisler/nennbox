import { and, eq } from 'drizzle-orm';
import type { Database, TransactionDatabase } from './database.js';
import { uuidPattern } from './database.js';
import { events, organizations } from './schema/organization.js';

function brandingSection(config: Record<string, unknown> | null | undefined) {
  const section = config?.branding;
  return section && typeof section === 'object' && !Array.isArray(section)
    ? (section as Record<string, unknown>)
    : {};
}

function nonempty(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() ? value.trim() : undefined;
}

export async function loadMailBranding(
  db: Database | TransactionDatabase,
  organizationId: string,
  eventId: string | null,
) {
  const [organization] = await db
    .select({
      name: organizations.name,
      contactEmail: organizations.contactEmail,
      imprintUrl: organizations.imprintUrl,
      privacyUrl: organizations.privacyUrl,
      config: organizations.registrationFormConfig,
      address: organizations.address,
    })
    .from(organizations)
    .where(eq(organizations.id, organizationId))
    .limit(1);
  if (!organization) return {};

  const [event] = eventId
    ? await db
        .select({
          address: events.organizerAddress,
          config: events.registrationFormConfig,
        })
        .from(events)
        .where(
          and(
            eq(events.organizationId, organizationId),
            eq(events.id, eventId),
          ),
        )
        .limit(1)
    : [];
  const branding = {
    ...brandingSection(organization.config),
    ...brandingSection(event?.config),
  };
  const color = nonempty(branding.primaryColor);
  const logoObjectId = nonempty(branding.logoLightObjectId);
  const name = nonempty(organization.name);
  const contactEmail = nonempty(organization.contactEmail);
  const address = nonempty(event?.address) ?? nonempty(organization.address);
  // Missing legal data is deliberately omitted; website-derived URLs are not legal sources.
  const imprintUrl = nonempty(organization.imprintUrl);
  const privacyUrl = nonempty(organization.privacyUrl);
  return {
    ...(name ? { name } : {}),
    ...(contactEmail ? { contactEmail } : {}),
    ...(address ? { address } : {}),
    ...(imprintUrl ? { imprintUrl } : {}),
    ...(privacyUrl ? { privacyUrl } : {}),
    ...(color && /^#[0-9a-f]{6}$/i.test(color) ? { color } : {}),
    ...(logoObjectId && uuidPattern.test(logoObjectId) ? { logoObjectId } : {}),
  };
}

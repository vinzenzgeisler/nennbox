import { eq } from 'drizzle-orm';
import {
  defaultParticipantNotificationSettings,
  participantNotificationHtml,
  participantNotificationKeys,
  ParticipantNotificationSettingsSchema,
  readParticipantNotificationSettings,
} from '@nennbox/core';
import type {
  ParticipantNotificationKey,
  ParticipantNotificationSettings,
  ParticipantNotificationSettingsRepository,
} from '@nennbox/core';
import type { Database } from './database.js';
import { organizations } from './schema/organization.js';

export async function loadParticipantNotificationTemplate(
  executor: Pick<Database, 'select'>,
  organizationId: string,
  key: ParticipantNotificationKey,
  locale: import('@nennbox/contracts').ParticipantLocale,
) {
  const [row] = await executor
    .select({ settings: organizations.participantNotificationSettings })
    .from(organizations)
    .where(eq(organizations.id, organizationId));
  return (
    row?.settings
      ? readParticipantNotificationSettings(row.settings)
      : defaultParticipantNotificationSettings()
  )[key][locale === 'en' ? 'en' : 'de'];
}
export function createParticipantNotificationSettingsRepository(
  db: Database,
): ParticipantNotificationSettingsRepository {
  return {
    async get(ctx) {
      const [row] = await db
        .select({ settings: organizations.participantNotificationSettings })
        .from(organizations)
        .where(eq(organizations.id, ctx.organizationId));
      return row?.settings
        ? readParticipantNotificationSettings(row.settings)
        : defaultParticipantNotificationSettings();
    },
    async update(ctx, settings: ParticipantNotificationSettings) {
      if (!ctx.permissions.has('organization:update'))
        throw new Error('Forbidden');
      const parsed = ParticipantNotificationSettingsSchema.parse(settings);
      const [row] = await db
        .update(organizations)
        .set({ participantNotificationSettings: parsed, updatedAt: new Date() })
        .where(eq(organizations.id, ctx.organizationId))
        .returning({ id: organizations.id });
      if (!row) throw new Error('Organization not found');
      return parsed;
    },
  };
}

export async function loadParticipantNotificationMailTemplate(
  db: Pick<Database, 'select'>,
  organizationId: string,
  key: string,
  locale: string,
) {
  if ((participantNotificationKeys as readonly string[]).includes(key)) {
    const settings = await loadParticipantNotificationTemplate(
      db,
      organizationId,
      key as ParticipantNotificationKey,
      locale === 'en' ? 'en' : 'de',
    );
    const label = locale === 'en' ? 'Go to your entry' : 'Zu deiner Nennung';
    // Payment mails carry the payment options, not a link; the club decides which.
    const text =
      /{{\s*portalUrl\s*}}/.test(settings.text) ||
      /^payment-(reminder|methods)/.test(key)
        ? settings.text
        : `${settings.text}\n\n${label}: {{portalUrl}}`;
    return {
      enabled: settings.enabled,
      subject: settings.subject,
      text,
      html: participantNotificationHtml(text),
    };
  }
  return null;
}

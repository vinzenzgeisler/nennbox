import { eq } from 'drizzle-orm';
import {
  defaultParticipantNotificationSettings,
  participantNotificationKeys,
  ParticipantNotificationSettingsSchema,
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
  locale: 'de' | 'en',
) {
  const [row] = await executor
    .select({ settings: organizations.participantNotificationSettings })
    .from(organizations)
    .where(eq(organizations.id, organizationId));
  return (
    row?.settings
      ? ParticipantNotificationSettingsSchema.parse(row.settings)
      : defaultParticipantNotificationSettings()
  )[key][locale];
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
        ? ParticipantNotificationSettingsSchema.parse(row.settings)
        : defaultParticipantNotificationSettings();
    },
    async update(ctx, settings: ParticipantNotificationSettings) {
      if (!ctx.permissions.has('role:admin')) throw new Error('Forbidden');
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
    const text = /{{\s*portalUrl\s*}}/.test(settings.text)
      ? settings.text
      : settings.text + '\n\n{{portalUrl}}';
    const html = text
      .replace(
        /[&<>"']/g,
        (c) =>
          ({
            '&': '&amp;',
            '<': '&lt;',
            '>': '&gt;',
            '"': '&quot;',
            "'": '&#39;',
          })[c]!,
      )
      .replace(/\r?\n/g, '<br>');
    return {
      enabled: settings.enabled,
      subject: settings.subject,
      text,
      html: `<p>${html}</p>`,
    };
  }
  return null;
}

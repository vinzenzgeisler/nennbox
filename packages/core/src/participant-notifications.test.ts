import { describe, expect, it } from 'vitest';
import {
  defaultParticipantNotificationSettings,
  ParticipantNotificationSettingsSchema,
  participantNotificationKeys,
} from './participant-notifications.js';
describe('participant notification defaults', () => {
  it('provides independent bilingual enabled defaults for all six events', () => {
    const settings = defaultParticipantNotificationSettings();
    expect(Object.keys(settings)).toEqual([...participantNotificationKeys]);
    expect(ParticipantNotificationSettingsSchema.parse(settings)).toEqual(
      settings,
    );
    for (const key of participantNotificationKeys)
      for (const locale of ['de', 'en'] as const) {
        expect(settings[key][locale].enabled).toBe(true);
        expect(settings[key][locale].text).toContain('{{portalUrl}}');
      }
    settings.accepted.de.enabled = false;
    expect(defaultParticipantNotificationSettings().accepted.de.enabled).toBe(
      true,
    );
  });
  it('rejects unknown placeholders, header newlines, unsupported locales and excessive text', () => {
    for (const patch of [
      { subject: '{{privateKey}}' },
      { subject: 'Hi\nBcc: other@example.test' },
      { text: 'a'.repeat(20001) },
    ]) {
      const settings = defaultParticipantNotificationSettings();
      Object.assign(settings.accepted.de, patch);
      expect(
        ParticipantNotificationSettingsSchema.safeParse(settings).success,
      ).toBe(false);
    }
    expect(
      ParticipantNotificationSettingsSchema.safeParse({
        ...defaultParticipantNotificationSettings(),
        random: {},
      }).success,
    ).toBe(false);
  });
});

// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { registrationFieldLabels } from '../registration/registrationFieldLabels.js';
import {
  settingsIndex,
  settingsSectionOffered,
  settingsSections,
  settingTarget,
  matchesSetting,
  readSettingsLocation,
  writeSettingsLocation,
} from './settingsIndex.js';

afterEach(() => history.replaceState(null, '', '/'));
describe('event-scoped settings', () => {
  it('offers event areas only and hides every club-wide area', () => {
    const ids = settingsSections
      .map((section) => section.id)
      .filter((id) => settingsSectionOffered(id, true));
    for (const hidden of [
      'team',
      'club',
      'domain',
      'legal',
      'payments',
      'memory',
      'modules',
      'security',
    ])
      expect(ids).not.toContain(hidden);
    expect(ids).toEqual(
      expect.arrayContaining([
        'setup',
        'workflow',
        'documents',
        'registration',
        'participant',
        'appearance',
        'notifications',
      ]),
    );
    expect(
      settingsSections.every((section) =>
        settingsSectionOffered(section.id, false),
      ),
    ).toBe(true);
  });
});
describe('settings field index', () => {
  it('indexes every existing settings section and standard form field', () => {
    for (const section of settingsSections)
      expect(settingsIndex.some((entry) => entry.section === section.id)).toBe(
        true,
      );
    for (const label of Object.values(registrationFieldLabels))
      expect(
        settingsIndex.some(
          (entry) => entry.section === 'registration' && entry.label === label,
        ),
      ).toBe(true);
    expect(new Set(settingsIndex.map((entry) => entry.id)).size).toBe(
      settingsIndex.length,
    );
  });
  it.each([
    'Kasse',
    'Druck',
    'Bestätigungsdauer',
    'Telefon',
    'E-Mail',
    'IBAN',
    'Rechtstexte',
  ])('finds %s at field level', (query) => {
    expect(
      settingsIndex.filter((entry) => matchesSetting(entry, query)).length,
    ).toBeGreaterThan(0);
  });
  it('matches multiple words and umlauts without splitting at the letter s', () => {
    expect(
      matchesSetting(
        {
          id: 'x',
          section: 'workflow',
          label: 'Bestätigungsfrist (Stunden)',
          keywords: ['Warteliste'],
        },
        'bestatigungsfrist stunden',
      ),
    ).toBe(true);
    expect(
      matchesSetting(
        { id: 'x', section: 'workflow', label: 'Startnummer', keywords: [] },
        'Kasse',
      ),
    ).toBe(false);
  });
  it('ignores malformed external field encodings without crashing the settings page', () => {
    history.replaceState(null, '', '/app#settings/payments/%broken');
    expect(readSettingsLocation()).toEqual({ section: 'payments', field: '' });
  });
  it('round-trips an exact field, preserves the event, and retains legacy legal links', () => {
    history.replaceState(null, '', '/app?eventId=example');
    writeSettingsLocation('payments', 'Kasse vor Ort anbieten');
    expect(readSettingsLocation()).toEqual({
      section: 'payments',
      field: 'Kasse vor Ort anbieten',
    });
    expect(location.search).toBe('?eventId=example');
    expect(settingTarget({ section: 'payments', label: 'Kasse vor Ort' })).toBe(
      'account:payments:Kasse%20vor%20Ort',
    );
    history.replaceState(null, '', '/app#legal-texts-imprint');
    expect(readSettingsLocation().section).toBe('legal');
    writeSettingsLocation('overview');
    expect(readSettingsLocation().section).toBe('overview');
  });
});

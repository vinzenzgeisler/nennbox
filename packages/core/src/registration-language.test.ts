import { describe, expect, it } from 'vitest';
import {
  assertRegistrationLanguage,
  parseParticipantLocale,
} from './registration-language.js';

describe('offered registration language guard', () => {
  it.each(['de', 'en'])('retains the legacy %s default', (language) => {
    expect(() => assertRegistrationLanguage({}, language)).not.toThrow();
  });
  it.each(['cs', 'pl', 'fr', 'EN', ''])(
    'never falls back from %s',
    (language) => {
      expect(() => assertRegistrationLanguage({}, language)).toThrow(
        expect.objectContaining({ reason: 'language-not-offered' }),
      );
    },
  );
  it.each(['de', 'en', 'cs', 'pl'] as const)(
    'uses the explicit %s list',
    (language) => {
      expect(() =>
        assertRegistrationLanguage({ languages: [language] }, language),
      ).not.toThrow();
      expect(() =>
        assertRegistrationLanguage(
          { languages: [language] },
          language === 'de' ? 'en' : 'de',
        ),
      ).toThrow(expect.objectContaining({ reason: 'language-not-offered' }));
    },
  );
});

describe('stored participant locale parsing', () => {
  it.each(['de', 'en', 'cs', 'pl'])(
    'preserves %s without fallback',
    (language) => {
      expect(parseParticipantLocale(language)).toBe(language);
    },
  );
  it('rejects unknown evidence rather than relabeling it German', () => {
    expect(() => parseParticipantLocale('fr')).toThrow();
  });
});

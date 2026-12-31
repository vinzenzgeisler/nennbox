import { describe, expect, it } from 'vitest';
import {
  AuthorTranslationsSchema,
  EventLanguagesSchema,
  ParticipantLocaleSchema,
} from './event-languages.js';
import { CreateEventRequest, EventSchema } from './events.js';

const input = {
  slug: 'language-contract',
  name: 'Original name',
  startsOn: '2030-06-01',
  endsOn: '2030-06-02',
};

describe('event language contracts', () => {
  it('accepts all participant locales without enabling a public form language', () => {
    expect(EventLanguagesSchema.parse(['de', 'en', 'cs', 'pl'])).toEqual([
      'de',
      'en',
      'cs',
      'pl',
    ]);
    expect(ParticipantLocaleSchema.safeParse('fr').success).toBe(false);
  });
  it.each([[], ['de', 'de'], ['fr'], ['DE'], ['de', null]])(
    'rejects invalid language lists %j',
    (...languages) => {
      expect(EventLanguagesSchema.safeParse(languages).success).toBe(false);
    },
  );
  it('keeps old requests optional and projects DE/EN for legacy responses', () => {
    expect(CreateEventRequest.parse(input)).toEqual(input);
    expect(CreateEventRequest.partial().parse({ name: 'Updated' })).toEqual({
      name: 'Updated',
    });
    expect(
      EventSchema.parse({
        ...input,
        id: '00000000-0000-4000-8000-000000000001',
        organizationId: '00000000-0000-4000-8000-000000000002',
        status: 'draft',
      }).languages,
    ).toEqual(['de', 'en']);
  });
  it('requires explicit nonempty author translation status without invented text', () => {
    const translations = {
      cs: { status: 'missing' },
      en: { status: 'draft', text: 'English name' },
      pl: { status: 'machine-review-pending', text: 'Polska nazwa' },
    };
    expect(AuthorTranslationsSchema.parse(translations)).toEqual(translations);
    for (const invalid of [
      { en: 'English' },
      { en: { text: 'English' } },
      { en: { status: 'reviewed', text: '  ' } },
      { cs: { status: 'missing', text: 'Invented fallback' } },
      { fr: { status: 'source', text: 'Nom' } },
    ])
      expect(AuthorTranslationsSchema.safeParse(invalid).success).toBe(false);
  });
  it('retains the original event name alongside translations', () => {
    const translations = {
      name: { en: { status: 'reviewed', text: 'English name' } },
    };
    expect(
      CreateEventRequest.parse({ ...input, languages: ['de'], translations }),
    ).toEqual({ ...input, languages: ['de'], translations });
    expect(
      CreateEventRequest.safeParse({ ...input, translations: { unknown: {} } })
        .success,
    ).toBe(false);
  });
});

import { describe, expect, it } from 'vitest';
import {
  formatDate,
  formatNumber,
  participantLocales,
  resolveParticipantLocale,
  translate,
  type CatalogSet,
} from './i18n.js';
import { registrationValidationCatalogs } from './i18n/registration-validation.js';
import { checkCatalogs } from './i18n/check-catalogs.js';

const plurals = {
  de: {
    metadata: { status: 'source' },
    messages: {
      attempts: { one: '{count} Versuch', other: '{count} Versuche' },
    },
  },
  en: {
    metadata: { status: 'translated' },
    messages: {
      attempts: { one: '{count} attempt', other: '{count} attempts' },
    },
  },
  cs: {
    metadata: { status: 'translated' },
    messages: {
      attempts: {
        one: '{count} pokus',
        few: '{count} pokusy',
        many: '{count} pokusu',
        other: '{count} pokusů',
      },
    },
  },
  pl: {
    metadata: { status: 'translated' },
    messages: {
      attempts: {
        one: '{count} próba',
        few: '{count} próby',
        many: '{count} prób',
        other: '{count} próby',
      },
    },
  },
} as const satisfies CatalogSet<'attempts'>;

describe('shared i18n foundation', () => {
  it.each([
    [undefined, 'de'],
    [null, 'de'],
    ['', 'de'],
    ['fr-FR', 'de'],
    ['DE-de', 'de'],
    ['en-GB', 'en'],
    ['cs_CZ', 'cs'],
    [' pl-PL ', 'pl'],
  ])('resolves %s to %s with German fallback', (input, expected) => {
    expect(resolveParticipantLocale(input)).toBe(expected);
  });

  it('falls back to the German message and German plural rules', () => {
    const catalogs: CatalogSet = {
      de: {
        metadata: { status: 'source' },
        messages: {
          welcome: 'Hallo {name}',
          attempts: { one: 'Ein Versuch', other: '{count} Versuche' },
        },
      },
      pl: { metadata: { status: 'translated' }, messages: {} },
    };
    expect(translate(catalogs, 'fr', 'welcome', { name: '<Lena>' })).toBe(
      'Hallo <Lena>',
    );
    expect(translate(catalogs, 'pl', 'attempts', { count: 1 })).toBe(
      'Ein Versuch',
    );
    expect(translate(catalogs, 'pl', 'attempts', { count: 2 })).toBe(
      '2 Versuche',
    );
    expect(() => translate(catalogs, 'en', 'absent')).toThrow('Missing German');
    expect(() => translate(catalogs, 'de', 'welcome')).toThrow(
      'Missing i18n parameter: name',
    );
  });

  it.each([
    ['de', 1, '1 Versuch'],
    ['de', 2, '2 Versuche'],
    ['en', 1, '1 attempt'],
    ['en', 2, '2 attempts'],
    ['cs', 1, '1 pokus'],
    ['cs', 3, '3 pokusy'],
    ['cs', 5, '5 pokusů'],
    ['cs', 1.5, '1.5 pokusu'],
    ['pl', 1, '1 próba'],
    ['pl', 2, '2 próby'],
    ['pl', 5, '5 prób'],
    ['pl', 12, '12 prób'],
    ['pl', 22, '22 próby'],
    ['pl', 1.5, '1.5 próby'],
  ])('selects %s plural for %s', (locale, count, expected) => {
    expect(translate(plurals, locale, 'attempts', { count })).toBe(expected);
  });

  it('requires finite numeric plural counts', () => {
    for (const count of [undefined, '2', NaN, Infinity]) {
      expect(() =>
        translate(
          plurals,
          'cs',
          'attempts',
          count === undefined ? {} : { count },
        ),
      ).toThrow('finite count');
    }
  });

  it.each(participantLocales)(
    'formats numbers/currency and explicit event time zones in %s',
    (locale) => {
      expect(
        formatNumber(1234.5, locale, { style: 'currency', currency: 'EUR' }),
      ).toBe(
        new Intl.NumberFormat(locale, {
          style: 'currency',
          currency: 'EUR',
        }).format(1234.5),
      );
      const instant = new Date('2027-05-01T22:30:00Z');
      const options = {
        timeZone: 'Europe/Berlin',
        dateStyle: 'short',
      } as const;
      expect(formatDate(instant, locale, options)).toBe(
        new Intl.DateTimeFormat(locale, options).format(instant),
      );
    },
  );

  it('uses German formatting for unsupported languages and preserves explicit time zones', () => {
    expect(formatNumber(1234.5, 'fr')).toBe('1.234,5');
    const instant = new Date('2027-05-01T22:30:00Z');
    expect(
      formatDate(instant, 'de', {
        timeZone: 'Europe/Berlin',
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
      }),
    ).toBe('02.05.2027');
    expect(
      formatDate(instant, 'de', {
        timeZone: 'UTC',
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
      }),
    ).toBe('01.05.2027');
  });

  it('has all four validation catalogs and marks CS/PL as machine translations awaiting review', () => {
    expect(checkCatalogs('validation', registrationValidationCatalogs)).toEqual(
      [],
    );
    expect(checkCatalogs('plural-example', plurals)).toEqual([]);
    for (const locale of ['cs', 'pl'] as const) {
      expect(registrationValidationCatalogs[locale].metadata).toEqual({
        status: 'machine-review-pending',
        note: 'maschinell erstellt, Prüfung durch Muttersprachler ausstehend',
      });
      expect(
        translate(registrationValidationCatalogs, locale, 'passengerRequired'),
      ).not.toBe(registrationValidationCatalogs.de.messages.passengerRequired);
    }
  });
});

describe('catalog diagnostics', () => {
  it('reports missing and surplus keys per language', () => {
    const broken = structuredClone(
      registrationValidationCatalogs,
    ) as unknown as Record<string, { messages: Record<string, string> }>;
    delete broken.cs!.messages.emailError;
    broken.pl!.messages.typo = 'Nieznany klucz';
    expect(checkCatalogs('validation', broken)).toEqual([
      'validation/cs: missing key emailError',
      'validation/pl: unexpected key typo',
    ]);
  });

  it('rejects missing catalogs and unexpected locales', () => {
    expect(checkCatalogs('x', {})).toEqual([
      'x: missing German source catalog',
    ]);
    expect(
      checkCatalogs('x', {
        ...registrationValidationCatalogs,
        cs: undefined,
        fr: {},
      }),
    ).toEqual(['x/fr: unexpected locale', 'x/cs: missing catalog']);
  });

  it('rejects changed placeholders, empty messages, wrong kinds and incomplete plurals', () => {
    const broken = {
      ...plurals,
      en: { metadata: { status: 'translated' }, messages: { attempts: ' ' } },
      cs: {
        metadata: { status: 'translated' },
        messages: {
          attempts: { other: '{wrong} pokusů', zero: '{count} nic' },
        },
      },
      pl: {
        metadata: { status: 'translated' },
        messages: { attempts: '{count} próba' },
      },
    };
    const errors = checkCatalogs('x', broken);
    expect(errors).toContain(
      'x/en/attempts: messages must be non-empty strings',
    );
    expect(errors).toContain('x/cs/attempts: missing plural form one');
    expect(errors).toContain('x/cs/attempts: missing plural form few');
    expect(errors).toContain('x/cs/attempts: missing plural form many');
    expect(errors).toContain('x/cs/attempts: unexpected plural form zero');
    expect(errors).toContain(
      'x/cs/attempts: placeholders differ from German (count)',
    );
    expect(errors).toContain('x/pl/attempts: message kind differs from German');
  });

  it('validates the German source too and requires review metadata', () => {
    expect(
      checkCatalogs(
        'x',
        {
          de: {
            metadata: { status: 'invalid' },
            messages: { bad: { one: 'Ein {name}' } },
          },
        },
        ['de'],
      ),
    ).toEqual([
      'x/de: invalid translation status',
      'x/de/bad: missing plural form other',
    ]);
    expect(
      checkCatalogs('x', {
        ...registrationValidationCatalogs,
        pl: {
          metadata: { status: 'machine-review-pending' },
          messages: registrationValidationCatalogs.pl.messages,
        },
      }),
    ).toEqual(['x/pl: machine translation requires a review note']);
  });
});

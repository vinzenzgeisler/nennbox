import { describe, expect, it } from 'vitest';
import { COUNTRY_CODES, countryOptions } from './countries.js';

describe('ISO countries', () => {
  it('contains all 249 assigned, unique alpha-2 codes including territories', () => {
    expect(COUNTRY_CODES).toHaveLength(249);
    expect(new Set(COUNTRY_CODES).size).toBe(249);
    expect(COUNTRY_CODES.every((code) => /^[A-Z]{2}$/.test(code))).toBe(true);
    for (const code of ['AX', 'BQ', 'BV', 'HM', 'PS', 'SS', 'UM'])
      expect(COUNTRY_CODES).toContain(code);
    expect(COUNTRY_CODES).not.toContain('XK');
  });

  it.each(['de', 'en'])(
    'puts DE/AT/CH first and sorts localized names in %s',
    (locale) => {
      const options = countryOptions(locale);
      expect(options.slice(0, 3).map(({ code }) => code)).toEqual([
        'DE',
        'AT',
        'CH',
      ]);
      expect(new Set(options.map(({ code }) => code))).toEqual(
        new Set(COUNTRY_CODES),
      );
      const names = new Intl.DisplayNames(locale, { type: 'region' });
      expect(options.every(({ code, label }) => label === names.of(code))).toBe(
        true,
      );
      const remaining = options.slice(3).map(({ label }) => label);
      expect(remaining).toEqual(
        [...remaining].sort(new Intl.Collator(locale).compare),
      );
    },
  );

  it('localizes names but never changes stored codes', () => {
    expect(countryOptions('de')[0]).toEqual({
      code: 'DE',
      label: 'Deutschland',
    });
    expect(countryOptions('en')[0]).toEqual({ code: 'DE', label: 'Germany' });
  });
});

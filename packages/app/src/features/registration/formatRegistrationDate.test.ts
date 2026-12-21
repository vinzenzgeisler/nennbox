import { expect, it } from 'vitest';
import { formatRegistrationDate } from './formatRegistrationDate.js';

it.each([
  ['de', '16.05.1981'],
  ['en', '16/05/1981'],
] as const)(
  'localizes a calendar date for %s without shifting its day',
  (locale, expected) => {
    expect(formatRegistrationDate('1981-05-16', locale)).toBe(expected);
    expect(formatRegistrationDate('2024-02-29', locale)).toBe(
      locale === 'de' ? '29.02.2024' : '29/02/2024',
    );
  },
);

it('omits an unset optional date', () => {
  expect(formatRegistrationDate('', 'de')).toBe('');
});

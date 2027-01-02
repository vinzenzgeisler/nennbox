import { expect, it } from 'vitest';
import { ageOn } from './passenger-age.js';

it.each([
  ['2030-05-04', 17],
  ['2030-05-05', 18],
  ['2030-05-06', 18],
])('counts whole years on %s in UTC', (onDate, age) => {
  expect(ageOn('2012-05-05', onDate)).toBe(age);
});

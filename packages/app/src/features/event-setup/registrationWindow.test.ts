import { afterEach, expect, it } from 'vitest';
import {
  localRegistrationTime,
  registrationInstant,
  registrationWindow,
} from './registrationWindow.js';

const previous = process.env.TZ;
afterEach(() => {
  if (previous === undefined) delete process.env.TZ;
  else process.env.TZ = previous;
});
it('uses the displayed local time zone, including winter and summer offsets', () => {
  process.env.TZ = 'Europe/Berlin';
  expect(registrationInstant('2027-01-01T12:00')).toBe(
    '2027-01-01T11:00:00.000Z',
  );
  expect(registrationInstant('2027-07-01T12:00')).toBe(
    '2027-07-01T10:00:00.000Z',
  );
  expect(localRegistrationTime('2027-07-01T10:00:00Z')).toBe(
    '2027-07-01T12:00:00',
  );
});
it('rejects nonexistent DST times and inverted windows; empty values remove deadlines', () => {
  process.env.TZ = 'Europe/Berlin';
  expect(() => registrationInstant('2027-03-28T02:30')).toThrow(
    /Zeitumstellung/,
  );
  expect(() =>
    registrationWindow({
      registrationOpensAt: '2027-01-02T12:00',
      registrationClosesAt: '2027-01-01T12:00',
    }),
  ).toThrow(/Nennschluss/);
  expect(registrationWindow({})).toEqual({
    registrationOpensAt: null,
    registrationClosesAt: null,
  });
});
it('preserves the original instant on unrelated edits during the repeated DST hour', () => {
  process.env.TZ = 'Europe/Berlin';
  const instant = '2027-10-31T02:30:00+01:00';
  expect(
    registrationWindow({
      registrationClosesAt: localRegistrationTime(instant),
      registrationOriginals: { registrationClosesAt: instant },
    }).registrationClosesAt,
  ).toBe(instant);
});
it('compares original timestamps by instant rather than offset spelling', () => {
  process.env.TZ = 'Europe/Berlin';
  expect(() =>
    registrationWindow({
      registrationOpensAt: '2027-01-01T12:00:00',
      registrationClosesAt: '2027-01-01T11:30:00',
      registrationOriginals: {
        registrationOpensAt: '2027-01-01T11:00:00Z',
        registrationClosesAt: '2027-01-01T11:30:00+01:00',
      },
    }),
  ).toThrow();
});

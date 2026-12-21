import { describe, expect, it } from 'vitest';
import {
  isAcceptableStaffPassword,
  staffPasswordPolicy,
} from './auth-password.js';

describe('staff password policy', () => {
  it.each([
    '',
    '123456789',
    'uniquebutshort',
    'passwordpassword',
    'PASSWORD123456789',
    'aaaaaaaaaaaaaaa',
    '123456789012345',
    'password123',
    'Passwort123!',
    'QWERTYUIOP',
    '1111111111',
    'hallohallo123',
    'welcome1234',
    'nennbox2026!',
  ])('rejects short/common/repeated password %s', (value) => {
    expect(isAcceptableStaffPassword(value)).toBe(false);
  });
  it('accepts long passphrases without arbitrary composition rules', () => {
    expect(isAcceptableStaffPassword('é'.repeat(20))).toBe(true);
    expect(isAcceptableStaffPassword('Verein am See seit 1987')).toBe(true);
    expect(isAcceptableStaffPassword('Brücken über den grünen Fluss')).toBe(
      true,
    );
    expect(staffPasswordPolicy.minLength).toBe(15);
    expect(isAcceptableStaffPassword('uniquebutshort!')).toBe(true);
    expect(isAcceptableStaffPassword('only lowercase words')).toBe(true);
    expect(isAcceptableStaffPassword('8317409562831740')).toBe(true);
  });
  it('bounds input and counts Unicode code points, not UTF-16 halves', () => {
    expect(isAcceptableStaffPassword('😀😁😂😃😄😅😆😉😊')).toBe(false);
    expect(isAcceptableStaffPassword('😀😁😂😃😄😅😆😉😊😋😎😍😘🥰😗')).toBe(
      true,
    );
    expect(isAcceptableStaffPassword('a'.repeat(1025))).toBe(false);
    expect(isAcceptableStaffPassword(null)).toBe(false);
    expect(isAcceptableStaffPassword('é'.repeat(14))).toBe(false);
  });
});

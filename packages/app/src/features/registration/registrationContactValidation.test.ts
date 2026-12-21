import { describe, expect, it } from 'vitest';
import { RegistrationContactFieldsSchema } from '@nennbox/contracts';
import { contactFormatError } from './registrationContactValidation.js';
describe('shared registration contact format messages', () => {
  for (const phone of [
    '',
    '+49 170 1234567',
    '12345',
    ' 12345 ',
    '999',
    'abc123',
    '1'.repeat(41),
  ])
    it('matches contract phone validation: ' + phone, () => {
      expect(!contactFormatError(phone, 'phone', 'de')).toBe(
        RegistrationContactFieldsSchema.safeParse({ phone }).success,
      );
    });
  for (const postalCode of ['', '53111', 'SW1A 1AA', 'A-1010', '1', '?123'])
    it('matches contract postal code validation: ' + postalCode, () => {
      expect(!contactFormatError(postalCode, 'postalCode', 'en')).toBe(
        RegistrationContactFieldsSchema.safeParse({ postalCode }).success,
      );
    });
});

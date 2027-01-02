import { describe, expect, it } from 'vitest';
import {
  PassengerCompletionRequest,
  PassengerLinkViewSchema,
} from './passenger.js';
import { participantLocales } from './i18n.js';

const passenger = {
  firstName: 'Locale',
  lastName: 'Passenger',
  email: null,
  dateOfBirth: '1990-01-01',
  country: null,
  phone: null,
  street: null,
  postalCode: null,
  city: null,
  emergencyContactName: null,
  emergencyContactPhone: null,
};
describe('prepared passenger locale contracts', () => {
  it.each(participantLocales)('preserves %s without relabeling', (language) => {
    expect(
      PassengerCompletionRequest.parse({
        token: 'a'.repeat(43),
        language,
        passenger,
        consents: [],
      }).language,
    ).toBe(language);
    expect(
      PassengerLinkViewSchema.parse({
        eventName: 'Event',
        className: 'Class',
        driverName: 'Driver',
        language,
        passenger,
        expiresAt: '2030-01-01T00:00:00Z',
        terms: [
          {
            key: 'participation',
            version: '1',
            language,
            text: 'Original',
            hash: 'a'.repeat(64),
            required: true,
          },
        ],
      }),
    ).toMatchObject({ language, terms: [{ language }] });
  });
  it('rejects unknown languages', () => {
    expect(
      PassengerCompletionRequest.safeParse({
        token: 'a'.repeat(43),
        language: 'fr',
        passenger,
        consents: [],
      }).success,
    ).toBe(false);
  });
});

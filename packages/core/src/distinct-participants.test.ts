import { describe, expect, it } from 'vitest';
import { validateDistinctParticipants } from './distinct-participants.js';

const driver = {
  firstName: 'Jörg',
  lastName: 'Müller',
  phone: '+49 (171) 234-567',
};

describe('distinct registration participants', () => {
  it('compares complete names without case, spacing or accents', () => {
    expect(
      validateDistinctParticipants({
        driver,
        emergencyContact: { name: '  JORG   MULLER ' },
        passenger: { firstName: '  JORG', lastName: 'MULLER ' },
      }),
    ).toEqual([
      'emergencyContactMatchesDriver',
      'passengerMatchesDriver',
      'passengerMatchesEmergencyContact',
    ]);
  });

  it('compares emergency and passenger independently of the driver', () => {
    expect(
      validateDistinctParticipants({
        driver,
        emergencyContact: { name: ' Anne   Weiß ' },
        passenger: { firstName: 'anne', lastName: 'weiß' },
      }),
    ).toEqual(['passengerMatchesEmergencyContact']);
  });

  it('compares formatted telephone numbers, including + and 00 country prefixes', () => {
    expect(
      validateDistinctParticipants({
        driver,
        emergencyContact: { phone: '0049 171 234 567' },
      }),
    ).toEqual(['emergencyPhoneMatchesDriver']);
  });

  it('does not equate empty or unfinished fields or different people', () => {
    expect(
      validateDistinctParticipants({
        driver,
        emergencyContact: { name: 'Jörg', phone: '' },
        passenger: { firstName: 'Jörg', lastName: '' },
      }),
    ).toEqual([]);
    expect(
      validateDistinctParticipants({
        driver,
        emergencyContact: { name: 'Anne Müller', phone: '+49 171 234 568' },
        passenger: { firstName: 'Anne', lastName: 'Schmidt' },
      }),
    ).toEqual([]);
  });
});

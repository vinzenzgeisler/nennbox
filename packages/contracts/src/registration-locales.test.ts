import { describe, expect, it } from 'vitest';
import {
  PublicRegistrationRequestSchema,
  PublicRegistrationResponseSchema,
  SaveRegistrationDraftRequestSchema,
  participantLocales,
} from './index.js';

const submission = {
  submissionId: '10000000-0000-4000-8000-000000000109',
  eventSlug: 'locales',
  formVersion: '1.0',
  person: {
    firstName: 'Locale',
    lastName: 'Driver',
    email: 'locale-contract@example.test',
  },
  entries: [
    {
      classId: '20000000-0000-4000-8000-000000000109',
      vehicle: { make: 'Test', model: 'Test', year: null, registration: null },
    },
  ],
  consents: [
    { key: 'terms', version: '1', hash: 'a'.repeat(64), accepted: true },
  ],
};
const draft = {
  eventSlug: 'locales',
  draft: {
    firstName: '',
    lastName: '',
    email: 'locale-draft-contract@example.test',
    dateOfBirth: '',
    guardianName: '',
    guardianEmail: '',
    vehicles: [],
    accepted: {},
  },
};
const response = {
  accepted: true,
  entryCount: 1,
  entries: [
    {
      entryId: '30000000-0000-4000-8000-000000000109',
      status: 'pending',
      waitlistPosition: null,
    },
  ],
};

describe('prepared registration participant locale contracts', () => {
  it.each(participantLocales)('preserves %s without a fallback', (language) => {
    expect(
      PublicRegistrationRequestSchema.parse({ ...submission, language })
        .language,
    ).toBe(language);
    expect(
      SaveRegistrationDraftRequestSchema.parse({ ...draft, language }).language,
    ).toBe(language);
    expect(
      PublicRegistrationResponseSchema.parse({ ...response, language })
        .language,
    ).toBe(language);
  });
  it.each(['fr', '', 'DE', 'cs-CZ'])(
    'rejects unknown/noncanonical %s rather than relabeling it',
    (language) => {
      expect(
        PublicRegistrationRequestSchema.safeParse({ ...submission, language })
          .success,
      ).toBe(false);
      expect(
        SaveRegistrationDraftRequestSchema.safeParse({ ...draft, language })
          .success,
      ).toBe(false);
      expect(
        PublicRegistrationResponseSchema.safeParse({ ...response, language })
          .success,
      ).toBe(false);
    },
  );
  it('keeps old stored submission responses byte-for-byte compatible', () => {
    expect(PublicRegistrationResponseSchema.parse(response)).toEqual(response);
    expect(PublicRegistrationResponseSchema.parse(response)).not.toHaveProperty(
      'language',
    );
  });
});

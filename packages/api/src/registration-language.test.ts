import { describe, expect, it } from 'vitest';
import { RegistrationUnavailable } from '@nennbox/core';
import { createApp } from './index.js';
import { testDeps, testRegistration } from './testing.js';

const orgId = '10000000-0000-4000-8000-000000000109';
const base =
  '/public/organizations/' + orgId + '/events/languages/registration';
const draft = {
  firstName: 'Language',
  lastName: 'Draft',
  email: 'language-draft-api@example.test',
  dateOfBirth: '',
  guardianName: '',
  guardianEmail: '',
  vehicles: [],
  accepted: {},
};
const submission = {
  submissionId: '20000000-0000-4000-8000-000000000109',
  eventSlug: 'languages',
  formVersion: '1.0',
  language: 'en',
  person: {
    firstName: 'Language',
    lastName: 'Submit',
    email: 'language-submit-api@example.test',
    dateOfBirth: '1990-01-01',
  },
  entries: [
    {
      classId: '30000000-0000-4000-8000-000000000109',
      vehicle: { make: 'Test', model: 'Test', year: 2000, registration: null },
    },
  ],
  consents: [
    { key: 'terms', version: '1', hash: 'a'.repeat(64), accepted: true },
  ],
};
function appFor(
  reason: ConstructorParameters<typeof RegistrationUnavailable>[0],
) {
  const reject = async () => {
    throw new RegistrationUnavailable(reason);
  };
  return createApp(
    testDeps({
      config: { deploymentMode: 'community', organizationId: orgId },
      organizations: { getById: async () => null, update: async () => null },
      events: { listByOrganization: async () => [], getById: async () => null },
      publicRegistrationRateLimits: {
        resolvePublicEvent: async () => ({
          eventId: 'languages',
          organization: null,
          event: null,
        }),
      },
      publicRegistration: testRegistration({
        submit: reject,
        saveDraft: reject,
        resumeDraft: reject,
      }),
    }),
  );
}
const incoming = { incoming: { socket: { remoteAddress: '192.0.2.109' } } };
const post = (body: unknown) => ({
  method: 'POST',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify(body),
});
describe('offered registration language errors', () => {
  it.each(['de', 'en', 'cs', 'pl'])(
    'passes %s through both public request schemas to the offered-list guard',
    async (language) => {
      for (const [path, body] of [
        [base + '/submissions', { ...submission, language }],
        [base + '/drafts', { eventSlug: 'languages', language, draft }],
      ] as const) {
        const response = await appFor('language-not-offered').request(
          path,
          post(body),
          incoming,
        );
        expect(response.status).toBe(400);
        expect(await response.json()).toEqual({
          error: 'language_not_offered',
        });
      }
    },
  );
  it.each([
    [base + '/submissions', submission],
    [base + '/drafts', { eventSlug: 'languages', language: 'en', draft }],
    ['/public/registration/resume', { token: 'a'.repeat(43) }],
  ])('returns an explicit language error at %s', async (path, body) => {
    const result = await appFor('language-not-offered').request(
      path,
      post(body),
      incoming,
    );
    expect(result.status).toBe(400);
    expect(await result.json()).toEqual({ error: 'language_not_offered' });
  });
  it('keeps other draft failures non-enumerating', async () => {
    const app = appFor('registration-closed');
    const saved = await app.request(
      base + '/drafts',
      post({
        eventSlug: 'languages',
        language: 'en',
        draft,
      }),
      incoming,
    );
    expect(saved.status).toBe(202);
    expect(await saved.json()).toEqual({ sent: true });
    const resumed = await app.request(
      '/public/registration/resume',
      post({ token: 'a'.repeat(43) }),
      incoming,
    );
    expect(resumed.status).toBe(404);
    expect(await resumed.json()).toEqual({ error: 'Resume link unavailable' });
  });
});

import { describe, expect, it } from 'vitest';
import {
  ParticipantMemoryManagementSchema,
  ParticipantMemoryViewSchema,
} from './participant-memory.js';
const consent = {
  granted: false,
  grantedAt: null,
  wordingVersion: 'v1',
  terms: { de: 'Eigenständiger Zweck', en: 'Separate purpose' },
};
describe('public participant memory contracts', () => {
  it('requires the actual versioned consent text and a bounded real retention value', () => {
    expect(
      ParticipantMemoryManagementSchema.safeParse({
        consent,
        retentionDays: 730,
        vehicles: [],
      }).success,
    ).toBe(true);
    expect(
      ParticipantMemoryManagementSchema.safeParse({
        consent: { ...consent, terms: undefined },
        retentionDays: 730,
        vehicles: [],
      }).success,
    ).toBe(false);
    expect(
      ParticipantMemoryManagementSchema.safeParse({
        consent,
        retentionDays: 0,
        vehicles: [],
      }).success,
    ).toBe(false);
  });
  it('strips legacy passenger and private transport properties from the app view', () => {
    const view = ParticipantMemoryViewSchema.parse({
      consent,
      offer: {
        source: {
          eventName: 'Bergpreis',
          eventStartsOn: '2026-01-01',
          capturedAt: '2026-01-01T00:00:00Z',
        },
        driver: [],
        vehicles: [],
        documents: [],
        passenger: [{ key: 'firstName', preview: 'PRIVATE' }],
      },
    });
    expect(JSON.stringify(view)).not.toContain('PRIVATE');
  });
});

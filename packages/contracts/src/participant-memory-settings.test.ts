import { expect, it } from 'vitest';
import {
  defaultParticipantMemoryRetention,
  participantMemoryRetentionOptions,
  ParticipantMemorySettingsSchema,
} from './participant-memory.js';
it('keeps the existing day contract and the agreed month display choices', () => {
  expect(defaultParticipantMemoryRetention).toEqual({
    defaultDays: 730,
    minimumDays: 365,
    maximumDays: 1095,
  });
  expect(participantMemoryRetentionOptions).toEqual([
    { months: 12, days: 365 },
    { months: 18, days: 548 },
    { months: 24, days: 730 },
    { months: 30, days: 913 },
    { months: 36, days: 1095 },
  ]);
  const parsed = ParticipantMemorySettingsSchema.parse({
    enabled: false,
    retentionDays: null,
    effectiveRetentionDays: 730,
    bounds: defaultParticipantMemoryRetention,
    storedParticipants: 0,
    purged: 0,
  });
  expect(parsed.enabled).toBe(false);
  expect(parsed).not.toHaveProperty('purged');
});

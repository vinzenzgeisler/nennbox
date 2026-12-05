import { describe, expect, it } from 'vitest';
import {
  assertParticipantRetentionMonths,
  planEventRetention,
} from './retention.js';

describe('event retention planner', () => {
  it('uses calendar months with month-end clamping and leap days', () => {
    expect(planEventRetention('2024-02-29')).toMatchObject({
      participantDeleteOn: '2025-02-28',
      healthDeleteOn: '2024-03-14',
      participantMonths: 12,
    });
    expect(planEventRetention('2026-08-31', 6).participantDeleteOn).toBe(
      '2027-02-28',
    );
  });
  it('enforces integer month bounds', () => {
    for (const n of [2, 37, 3.5, NaN])
      expect(() => assertParticipantRetentionMonths(n)).toThrow();
    for (const n of [3, 12, 36])
      expect(assertParticipantRetentionMonths(n)).toBe(n);
  });
});

import { describe, expect, it } from 'vitest';
import {
  normalizePostalAnswer,
  normalizePostalCode,
} from './participant-step-up-challenge.js';

const matches = (answer: string, stored: string) =>
  normalizePostalAnswer(answer, stored) === normalizePostalCode(stored);

describe('postal code answer matching', () => {
  it.each(['12345', 'D-12345', 'd 12345', 'D12345', '12-345', 'CH-12345'])(
    'accepts %s for 12345',
    (answer) => expect(matches(answer, '12345')).toBe(true),
  );
  it('ignores hyphens in the stored code too', () => {
    expect(matches('12345', '12-345')).toBe(true);
    expect(matches('PL 12345', '12-345')).toBe(true);
  });
  it('keeps letter formats working', () => {
    expect(matches('1234 AB', '1234 AB')).toBe(true);
    expect(matches('1234ab', '1234 AB')).toBe(true);
    expect(matches('SW1A 1AA', 'SW1A 1AA')).toBe(true);
    expect(matches('GB-SW1A 1AA', 'SW1A 1AA')).toBe(false);
  });
  it('rejects wrong codes even with a prefix', () => {
    expect(matches('D-12346', '12345')).toBe(false);
    expect(matches('ABCD-12345', '12345')).toBe(false);
    expect(matches('', '12345')).toBe(false);
  });
});

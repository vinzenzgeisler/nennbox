import { describe, expect, it } from 'vitest';
import { participantAccessTokenPattern } from './participant-access.js';

describe('participant access token grammar', () => {
  it('accepts legacy and personal link lengths with URL-safe characters', () => {
    for (const length of [40, 43, 64])
      expect(
        participantAccessTokenPattern.test('a_B-9'.repeat(13).slice(0, length)),
      ).toBe(true);
  });
  it('rejects short, long, padded, whitespace and URL tokens', () => {
    for (const token of [
      'a'.repeat(39),
      'a'.repeat(65),
      'a'.repeat(42) + '=',
      ' ' + 'a'.repeat(43),
      'https://example.test/' + 'a'.repeat(43),
    ])
      expect(participantAccessTokenPattern.test(token)).toBe(false);
  });
});

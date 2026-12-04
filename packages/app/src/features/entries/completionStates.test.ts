import { describe, expect, it } from 'vitest';
import type { EntryResponse } from '@nennbox/contracts';
import { completionStates } from './completionStates.js';

describe('paper waiver completeness', () => {
  it('uses the recorded paper receipt as the fourth point, independently of optional electronic dimensions', () => {
    const entry = { waiverReceived: false } as EntryResponse;
    expect(completionStates(entry)).toEqual([
      'not_relevant',
      'not_relevant',
      'not_relevant',
      'missing',
    ]);
    expect(completionStates({ ...entry, waiverReceived: true })).toEqual([
      'not_relevant',
      'not_relevant',
      'not_relevant',
      'done',
    ]);
  });
});

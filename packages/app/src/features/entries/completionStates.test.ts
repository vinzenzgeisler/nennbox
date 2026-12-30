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

  const withWaiver = (
    waiver: Record<string, unknown>,
    waiverReceived: boolean,
  ) =>
    ({
      waiverReceived,
      statusProjection: { dimensions: [{ key: 'waiver', ...waiver }] },
    }) as unknown as EntryResponse;

  it('never reports an unreceived on-site waiver as missing before the event day', () => {
    const entry = withWaiver(
      { meaning: 'in_progress', deferred: true, required: true },
      false,
    );
    expect(completionStates(entry)[3]).toBe('wait');
    expect(
      completionStates({ ...entry, waiverReceived: true } as EntryResponse)[3],
    ).toBe('done');
  });

  it('drops the waiver from the admission steps when it is not tracked', () => {
    const entry = withWaiver(
      { meaning: 'not_relevant', required: false },
      false,
    );
    expect(completionStates(entry)).toHaveLength(3);
    expect(
      completionStates({ ...entry, waiverReceived: true } as EntryResponse),
    ).toHaveLength(3);
  });

  it('keeps the waiver missing in advance mode', () => {
    expect(
      completionStates(
        withWaiver({ meaning: 'missing', required: true }, false),
      )[3],
    ).toBe('missing');
  });
});

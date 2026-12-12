import { describe, expect, it } from 'vitest';
import {
  CHALLENGE_FAILURE_WINDOW_MS,
  summarizeChallengeFailures,
} from './participant-challenge-history.js';

const at = (minutes: number) => new Date(Date.UTC(2026, 11, 12, 13, minutes));
const fail = (id: string, session: string | null, minutes: number) => ({
  id,
  sessionId: session,
  action: 'challenge-fail',
  occurredAt: at(minutes),
});

describe('summarizeChallengeFailures (#321)', () => {
  it('folds the wrong answers of one session into one window', () => {
    const [item, ...rest] = summarizeChallengeFailures([
      fail('3', 's1', 5),
      fail('1', 's1', 2),
      fail('2', 's1', 3),
    ]);
    expect(rest).toEqual([]);
    expect(item).toMatchObject({
      id: '1',
      label: 'portal_challenge_failed',
      count: 3,
      occurredAt: at(2),
      endedAt: at(5),
    });
  });

  it('keeps sessions apart and splits a session after a long pause', () => {
    const pause = CHALLENGE_FAILURE_WINDOW_MS / 60_000 + 1;
    const items = summarizeChallengeFailures([
      fail('1', 's1', 0),
      fail('2', 's2', 1),
      fail('3', 's1', pause),
    ]);
    expect(items.map((item) => item.count)).toEqual([1, 1, 1]);
  });

  it('ends the window at a success: 3 wrong, right, 2 wrong are two items', () => {
    const items = summarizeChallengeFailures([
      fail('1', 's1', 0),
      fail('2', 's1', 1),
      fail('3', 's1', 2),
      {
        id: 'ok',
        sessionId: 's1',
        action: 'challenge-confirm',
        occurredAt: at(3),
      },
      fail('4', 's1', 4),
      fail('5', 's1', 5),
    ]);
    expect(items.map((item) => [item.id, item.count])).toEqual([
      ['1', 3],
      ['4', 2],
    ]);
    const mail = summarizeChallengeFailures([
      fail('1', 's1', 0),
      {
        id: 'm',
        sessionId: null,
        action: 'step-up-confirm',
        occurredAt: at(1),
      },
      fail('2', 's1', 2),
    ]);
    expect(mail.map((item) => item.count)).toEqual([1, 1]);
  });

  it('lists the lock as its own item and never carries a person', () => {
    const items = summarizeChallengeFailures([
      fail('1', 's1', 0),
      { id: 'l', sessionId: 's1', action: 'challenge-lock', occurredAt: at(1) },
    ]);
    expect(items.map((item) => item.label)).toEqual([
      'portal_challenge_failed',
      'portal_challenge_locked',
    ]);
    expect(items.every((item) => item.actor === 'driver-portal')).toBe(true);
    expect(Object.keys(items[0]!).sort()).toEqual([
      'actor',
      'count',
      'detail',
      'endedAt',
      'id',
      'label',
      'occurredAt',
    ]);
  });
});

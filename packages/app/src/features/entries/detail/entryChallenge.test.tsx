import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { EntryResponse as Entry } from '@nennbox/contracts';
import { challengeWindow } from './entryChallenge.js';
import { EntryChallengeLock } from './EntryChallengeLock.js';
import { timelineFor } from './entryTimeline.js';

const entryWith = (adminHistory: unknown[]) =>
  ({ createdAt: '2026-12-01T00:00:00.000Z', adminHistory }) as unknown as Entry;

describe('security question in the office history (#321)', () => {
  it('names the window in local time, as one entry for several wrong answers', () => {
    const titles = timelineFor(
      entryWith([
        {
          id: 'w',
          kind: 'entry',
          label: 'portal_challenge_failed',
          actor: 'driver-portal',
          occurredAt: '2026-12-12T13:02:10.000Z',
          endedAt: '2026-12-12T13:05:40.000Z',
          count: 3,
          detail: '',
        },
        {
          id: 'one',
          kind: 'entry',
          label: 'portal_challenge_failed',
          actor: 'driver-portal',
          occurredAt: '2026-12-10T08:00:00.000Z',
          endedAt: '2026-12-10T08:00:20.000Z',
          count: 1,
          detail: '',
        },
      ]),
      null,
      new Map(),
    );
    expect(titles.map((item) => item.tone)).toEqual(['warn', 'warn', 'open']);
    expect(titles.map((item) => [item.title, item.actor])).toEqual([
      [
        'Sicherheitsabfrage: 3 falsche Antworten (12.12., 14:02–14:05)',
        'Teilnehmer',
      ],
      ['Sicherheitsabfrage: 1 falsche Antwort (10.12., 09:00)', 'Teilnehmer'],
      ['Nennung eingereicht', 'Teilnehmer'],
    ]);
  });

  it('names both days when a window crosses midnight', () => {
    expect(
      challengeWindow('2026-12-12T22:58:00.000Z', '2026-12-12T23:03:00.000Z'),
    ).toBe('12.12., 23:58 – 13.12., 00:03');
  });

  it('says that the participant lifts the lock with the mail code, and shows no other action', () => {
    const [lock] = timelineFor(
      entryWith([
        {
          id: 'l',
          kind: 'entry',
          label: 'portal_challenge_locked',
          actor: 'driver-portal',
          occurredAt: '2026-12-12T13:05:00.000Z',
          endedAt: '2026-12-12T13:05:00.000Z',
          count: 15,
          detail: '',
        },
      ]),
      null,
      new Map(),
    );
    // The hint stands once, in the banner, not repeated in the entry.
    expect(lock).toMatchObject({
      title: 'Sicherheitsabfrage gesperrt nach 15 falschen Antworten',
      tone: 'warn',
    });
    expect(lock?.detail).toBeUndefined();
    const html = renderToStaticMarkup(
      <EntryChallengeLock lockedAt="2026-12-12T13:05:00.000Z" />,
    );
    expect(html).toContain('nb-app-notice-warning');
    expect(html).not.toContain('nb-banner');
    expect(html).toContain('Sicherheitsabfrage gesperrt');
    expect(html).toContain('12.12., 14:05');
    expect(html).toContain('Code per Mail');
    expect(html).not.toContain('<button');
  });
});

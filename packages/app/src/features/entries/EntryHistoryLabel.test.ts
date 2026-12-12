import { describe, expect, it } from 'vitest';
import { formatEntryHistoryLabel, recentHistory } from './EntryHistoryLabel.js';

const item = (id: string, label: string, minutes: number, count?: number) => ({
  id,
  kind: 'entry' as const,
  label,
  occurredAt: new Date(Date.UTC(2026, 11, 12, 10, minutes)).toISOString(),
  ...(count ? { count } : {}),
});

describe('short preview of the history (#321)', () => {
  it('names the count of wrong answers and of the lock instead of a fixed number', () => {
    expect(
      formatEntryHistoryLabel('entry', 'portal_challenge_failed', null, 4),
    ).toBe('Sicherheitsabfrage: 4 falsche Antworten');
    expect(
      formatEntryHistoryLabel('entry', 'portal_challenge_locked', null, 15),
    ).toBe('Sicherheitsabfrage gesperrt nach 15 falschen Antworten');
  });

  it('keeps the last three real events and folds the security question into one line', () => {
    const lines = recentHistory(
      [
        item('a', 'payment', 1),
        item('b', 'acceptance: pending → accepted', 2),
        item('c', 'waiver: f_pending → f_signed', 3),
        item('d', 'verification: unverified → verified', 4),
        item('f1', 'portal_challenge_failed', 5, 5),
        item('f2', 'portal_challenge_failed', 6, 5),
        item('f3', 'portal_challenge_failed', 7, 5),
        item('l', 'portal_challenge_locked', 8, 15),
      ],
      null,
    );
    expect(lines.map((line) => line.id)).toEqual(['l', 'd', 'c', 'b']);
    expect(lines[0]!.text).toBe(
      'Sicherheitsabfrage gesperrt nach 15 falschen Antworten',
    );
  });

  it('sums wrong answers without a lock', () => {
    const [line] = recentHistory(
      [
        item('f1', 'portal_challenge_failed', 5, 5),
        item('f2', 'portal_challenge_failed', 6, 2),
      ],
      null,
    );
    expect(line!.text).toBe('Sicherheitsabfrage: 7 falsche Antworten');
  });
});

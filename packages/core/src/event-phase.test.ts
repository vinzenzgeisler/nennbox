import { describe, expect, it } from 'vitest';
import {
  deriveEventPhase,
  localDay,
  type EventPhaseInput,
} from './event-phase.js';

const zone = 'Europe/Berlin';
const base: EventPhaseInput = {
  status: 'open',
  registrationOpensAt: null,
  registrationClosesAt: '2026-03-20T22:59:00.000Z',
  startsOn: '2026-04-10',
  endsOn: '2026-04-12',
};
const at = (iso: string) => new Date(iso);

describe('deriveEventPhase', () => {
  it('shows preparation with the opening day as next milestone for a draft', () => {
    expect(
      deriveEventPhase(
        {
          ...base,
          status: 'draft',
          registrationOpensAt: '2026-02-01T08:00:00Z',
        },
        at('2026-01-20T10:00:00Z'),
        zone,
      ),
    ).toEqual({
      key: 'preparation',
      milestone: { kind: 'registration-opens', on: '2026-02-01', days: 12 },
    });
  });

  it('falls back to the event start when a draft has no opening time', () => {
    expect(
      deriveEventPhase(
        { ...base, status: 'draft' },
        at('2026-04-01T10:00:00Z'),
        zone,
      ),
    ).toEqual({
      key: 'preparation',
      milestone: { kind: 'event-starts', on: '2026-04-10', days: 9 },
    });
  });

  it('treats a published event before its opening time as preparation', () => {
    expect(
      deriveEventPhase(
        { ...base, registrationOpensAt: '2026-03-01T08:00:00Z' },
        at('2026-02-20T10:00:00Z'),
        zone,
      ).key,
    ).toBe('preparation');
  });

  it('counts down to the registration deadline while registration is open', () => {
    expect(deriveEventPhase(base, at('2026-03-08T10:00:00Z'), zone)).toEqual({
      key: 'registration-open',
      milestone: { kind: 'registration-closes', on: '2026-03-20', days: 12 },
    });
  });

  it('says 0 days on the day of the deadline, still open before the minute', () => {
    const phase = deriveEventPhase(base, at('2026-03-20T10:00:00Z'), zone);
    expect(phase.key).toBe('registration-open');
    expect(phase.milestone?.days).toBe(0);
    const sameDay = deriveEventPhase(
      { ...base, registrationClosesAt: '2026-03-21T21:00:00Z' },
      at('2026-03-21T08:00:00Z'),
      zone,
    );
    expect(sameDay.milestone).toMatchObject({
      kind: 'registration-closes',
      days: 0,
    });
  });

  it('ends registration when the closing time has passed even if the event is still open', () => {
    expect(deriveEventPhase(base, at('2026-03-25T10:00:00Z'), zone)).toEqual({
      key: 'registration-closed',
      milestone: { kind: 'event-starts', on: '2026-04-10', days: 16 },
    });
  });

  it('uses the lifecycle status for a manually closed event', () => {
    expect(
      deriveEventPhase(
        { ...base, status: 'closed' },
        at('2026-03-05T10:00:00Z'),
        zone,
      ).key,
    ).toBe('registration-closed');
  });

  it('moves to the event phase on the start day through the last day', () => {
    const closed = { ...base, status: 'closed' as const };
    expect(deriveEventPhase(closed, at('2026-04-10T08:00:00Z'), zone)).toEqual({
      key: 'event',
      milestone: { kind: 'event-ends', on: '2026-04-12', days: 2 },
    });
    expect(deriveEventPhase(closed, at('2026-04-12T20:00:00Z'), zone).key).toBe(
      'event',
    );
  });

  it('uses the organization time zone for the day boundary', () => {
    const closed = { ...base, status: 'closed' as const };
    // 22:30 UTC on the 9th is already the 10th in Berlin.
    expect(deriveEventPhase(closed, at('2026-04-09T22:30:00Z'), zone).key).toBe(
      'event',
    );
    expect(
      deriveEventPhase(closed, at('2026-04-09T22:30:00Z'), 'UTC').key,
    ).toBe('registration-closed');
  });

  it('is in completion after the event ends, closed or completed', () => {
    expect(
      deriveEventPhase(
        { ...base, status: 'closed' },
        at('2026-04-20T10:00:00Z'),
        zone,
      ),
    ).toEqual({ key: 'completion', milestone: null });
    expect(
      deriveEventPhase(
        { ...base, status: 'completed' },
        at('2026-04-20T10:00:00Z'),
        zone,
        '2027-04-12',
      ),
    ).toEqual({
      key: 'completion',
      milestone: { kind: 'data-deletion', on: '2027-04-12', days: 357 },
    });
  });

  it('shows no milestone for an archived event', () => {
    expect(
      deriveEventPhase(
        { ...base, status: 'archived' },
        at('2026-09-01T10:00:00Z'),
        zone,
      ),
    ).toEqual({ key: 'archived', milestone: null });
  });

  it('formats the local calendar day', () => {
    expect(localDay(at('2026-12-31T23:30:00Z'), zone)).toBe('2027-01-01');
  });
});

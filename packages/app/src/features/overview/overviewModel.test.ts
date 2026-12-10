import { describe, expect, it } from 'vitest';
import {
  classMeta,
  deadlineText,
  formatMoney,
  milestoneText,
  phaseIndex,
  phaseSteps,
  readinessRows,
  share,
  statusRows,
  totalCapacity,
  trendSummary,
  totalEntries,
  warningFilters,
  warningText,
} from './overviewModel.js';

const eventId = '11111111-1111-4111-8111-111111111111';
const warning = {
  type: 'unverified-email',
  count: 7,
  filter: { eventId, verificationStatus: 'unverified' },
} as const;

describe('overview model', () => {
  it('uses workflow labels, keys and order, including custom statuses sharing a category', () => {
    const workflow = [
      {
        key: 'review',
        labels: { de: 'Prüfung', en: 'Review' },
        category: 'pending',
        color: '#64748b',
      },
      {
        key: 'shortlist',
        labels: { de: 'Vorauswahl', en: 'Shortlist' },
        category: 'pending',
        color: '#64748b',
      },
      {
        key: 'cancelled',
        labels: { de: 'Abgesagt', en: 'Cancelled' },
        category: 'withdrawn',
        color: '#64748b',
      },
    ];
    expect(
      statusRows({ shortlist: 4, review: 2, legacy: 3 }, workflow),
    ).toEqual([
      { key: 'review', label: 'Prüfung', count: 2 },
      { key: 'shortlist', label: 'Vorauswahl', count: 4 },
      { key: 'cancelled', label: 'Abgesagt', count: 0 },
      { key: 'legacy', label: 'legacy', count: 3 },
    ]);
    expect(totalEntries({ accepted: 4, pending: 2 })).toBe(6);
  });

  it('words the deadline without inventing one', () => {
    expect(deadlineText(null).value).toBe('–');
    expect(deadlineText(1)).toEqual({ value: '1', detail: 'Tag' });
    expect(deadlineText(30)).toEqual({ value: '30', detail: 'Tage' });
    expect(deadlineText(0).detail).toMatch(/vorbei/);
  });

  it('uses the singular and the plural in warnings', () => {
    expect(warningText(warning)).toBe(
      '7 Nennungen ohne bestätigte E-Mail-Adresse',
    );
    expect(warningText({ ...warning, count: 1 })).toMatch(/^1 Nennung ohne/);
  });

  it('opens the list with exactly the delivered filter, and only for its own event', () => {
    expect(warningFilters(warning, eventId)).toEqual({
      verificationStatus: 'unverified',
    });
    expect(
      warningFilters(warning, '22222222-2222-4222-8222-222222222222'),
    ).toBeNull();
  });
});

describe('phase and key figures', () => {
  it('words the milestone with the days the server counted', () => {
    expect(milestoneText(null)).toBeNull();
    const at = (kind: 'registration-closes' | 'event-starts', days: number) =>
      milestoneText({ kind, on: '2027-03-01', days });
    expect(at('registration-closes', 12)).toBe('Nennschluss in 12 Tagen');
    expect(at('registration-closes', 1)).toBe('Nennschluss morgen');
    expect(at('event-starts', 0)).toBe('Veranstaltung beginnt heute');
  });

  it('lists the phases in lifecycle order and finds the current one', () => {
    expect(phaseSteps.map((step) => step.label)).toEqual([
      'Vorbereitung',
      'Nennung offen',
      'Nennschluss',
      'Veranstaltung',
      'Abschluss',
      'Archiv',
    ]);
    expect(phaseIndex('event')).toBe(3);
  });

  it('computes shares only against something to measure', () => {
    expect(share(1, 3)).toBe(33);
    expect(share(0, 0)).toBeNull();
  });

  it('adds capacities only when every class has a limit', () => {
    const item = (capacity: number | null) => ({
      classId: String(capacity),
      name: 'K',
      occupied: 0,
      capacity,
      waitlisted: 0,
      revenueCents: 0,
    });
    expect(totalCapacity([])).toBeNull();
    expect(totalCapacity([item(10), item(5)])).toBe(15);
    expect(totalCapacity([item(10), item(null)])).toBeNull();
  });

  it('summarizes the registration trend in words', () => {
    const day = (count: number) => ({ date: '2027-01-01', count });
    expect(trendSummary([day(1), day(0)])).toBe(
      '1 Nennung in den letzten 2 Tagen',
    );
    expect(trendSummary([day(2), day(3)])).toBe(
      '5 Nennungen in den letzten 2 Tagen',
    );
  });

  it('measures readiness against admitted entries and only links lists that can filter', () => {
    const rows = readinessRows({
      holdingPlace: 12,
      accepted: 10,
      paid: 7,
      documentsComplete: 8,
      startNumbered: 10,
      waiverReceived: 2,
    });
    expect(rows.map((row) => [row.key, row.done, row.total])).toEqual([
      ['accepted', 10, 12],
      ['paid', 7, 10],
      ['documents', 8, 10],
      ['startNumber', 10, 10],
      ['waiver', 2, 10],
    ]);
    expect(rows.filter((row) => row.filters).map((row) => row.key)).toEqual([
      'paid',
      'documents',
    ]);
  });

  it('describes waitlist and fees of a class', () => {
    const base = {
      classId: 'a',
      name: 'GT',
      occupied: 1,
      capacity: 2,
      waitlisted: 0,
      revenueCents: 0,
    };
    expect(classMeta(base, 'EUR')).toBe('');
    expect(
      classMeta({ ...base, waitlisted: 3, revenueCents: 12000 }, 'EUR'),
    ).toBe(`3 auf der Warteliste · Gebühren ${formatMoney(12000, 'EUR')}`);
  });
});

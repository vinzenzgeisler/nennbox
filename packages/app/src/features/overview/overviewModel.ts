import {
  EVENT_PHASE_KEYS,
  type EntryFilterKey,
  type EventOverview,
  type EventPhase,
  type EventPhaseKey,
} from '@nennbox/contracts';

export type EntryFilters = Partial<
  Record<EntryFilterKey | 'missingDocuments' | 'pendingChanges', string>
>;
export type EntriesTarget = { revision: number; filters: EntryFilters };
export const emptyEntriesTarget: EntriesTarget = { revision: 0, filters: {} };
export type OverviewStatus = {
  key: string;
  labels: { de: string; en: string };
  category: string;
  color: string;
};

import { formatMoney } from '../../format.js';
export { formatMoney };

export type StatusRow = { key: string; label: string; count: number };

/** Use exactly the active workflow's labels and order, never category aliases. */
export function statusRows(
  statuses: EventOverview['statuses'],
  workflowStatuses: OverviewStatus[],
): StatusRow[] {
  const known = new Set(workflowStatuses.map((status) => status.key));
  return [
    ...workflowStatuses.map((status) => ({
      key: status.key,
      label: status.labels.de,
      count: statuses[status.key] ?? 0,
    })),
    ...Object.entries(statuses)
      .filter(([key]) => !known.has(key))
      .map(([key, count]) => ({
        key,
        label: key.trim() || 'Unbekannter Status',
        count,
      })),
  ];
}

export const totalEntries = (statuses: EventOverview['statuses']): number =>
  Object.values(statuses).reduce((sum, count) => sum + count, 0);

export function deadlineText(days: number | null): {
  value: string;
  detail: string;
} {
  if (days === null)
    return { value: '–', detail: 'Kein Nennungsschluss festgelegt' };
  if (days === 0) return { value: '0', detail: 'Heute oder bereits vorbei' };
  return { value: String(days), detail: days === 1 ? 'Tag' : 'Tage' };
}

/** Wording of a warning from the overview; the server owns the filter, not the sentence. */
export function warningText(
  warning: EventOverview['warnings'][number],
): string {
  const noun = warning.count === 1 ? 'Nennung' : 'Nennungen';
  return `${warning.count} ${noun} ohne bestätigte E-Mail-Adresse`;
}

/**
 * The entry-list filters to open for a warning: exactly the ones the server delivered, and
 * only for the event that is shown, so a late answer cannot filter another event's list.
 */
export function warningFilters(
  warning: EventOverview['warnings'][number],
  eventId: string,
): EntryFilters | null {
  if (warning.filter.eventId !== eventId) return null;
  return { verificationStatus: warning.filter.verificationStatus };
}

export const phaseLabels: Record<EventPhaseKey, string> = {
  preparation: 'Vorbereitung',
  'registration-open': 'Nennung offen',
  'registration-closed': 'Nennschluss',
  event: 'Veranstaltung',
  completion: 'Abschluss',
  archived: 'Archiv',
};

export const phaseSteps = EVENT_PHASE_KEYS.map((key) => ({
  key,
  label: phaseLabels[key],
}));

export const phaseIndex = (key: EventPhaseKey): number =>
  EVENT_PHASE_KEYS.indexOf(key);

const milestoneNames: Record<
  NonNullable<EventPhase['milestone']>['kind'],
  string
> = {
  'registration-opens': 'Nennung öffnet',
  'registration-closes': 'Nennschluss',
  'event-starts': 'Veranstaltung beginnt',
  'event-ends': 'Veranstaltung endet',
  'data-deletion': 'Teilnehmerdaten werden gelöscht',
};

/** "Nennschluss in 12 Tagen"; the server counts the days, this only words them. */
export function milestoneText(
  milestone: EventPhase['milestone'],
): string | null {
  if (!milestone) return null;
  const name = milestoneNames[milestone.kind];
  if (milestone.days === 0) return `${name} heute`;
  if (milestone.days === 1) return `${name} morgen`;
  return `${name} in ${milestone.days} Tagen`;
}

const PERCENT = 100;

/** Whole percent, or null when there is nothing to measure against. */
export function share(part: number, total: number): number | null {
  return total > 0 ? Math.round((part / total) * PERCENT) : null;
}

/** Sum of all class capacities; null as soon as one class has no limit. */
export function totalCapacity(
  classes: EventOverview['classes'],
): number | null {
  if (classes.length === 0) return null;
  let sum = 0;
  for (const item of classes) {
    if (item.capacity === null) return null;
    sum += item.capacity;
  }
  return sum;
}

export const trendTotal = (trend: EventOverview['registrationTrend']): number =>
  trend.reduce((sum, day) => sum + day.count, 0);

export function trendSummary(
  trend: EventOverview['registrationTrend'],
): string {
  const total = trendTotal(trend);
  const noun = total === 1 ? 'Nennung' : 'Nennungen';
  return `${total} ${noun} in den letzten ${trend.length} Tagen`;
}

export type ReadinessRow = {
  key: 'accepted' | 'paid' | 'documents' | 'startNumber' | 'waiver';
  label: string;
  done: number;
  total: number;
  /** The list of what is still missing; only where the entry list can filter for it. */
  filters?: EntryFilters;
};

/** "x von y" of the start readiness. Everything but "Zugelassen" is measured against the admitted entries. */
export function readinessRows(
  readiness: EventOverview['readiness'],
): ReadinessRow[] {
  const { holdingPlace, accepted } = readiness;
  return [
    {
      key: 'accepted',
      label: 'Zugelassen',
      done: accepted,
      total: holdingPlace,
    },
    {
      key: 'paid',
      label: 'Bezahlt',
      done: readiness.paid,
      total: accepted,
      filters: { paymentStatus: 'outstanding' },
    },
    {
      key: 'documents',
      label: 'Unterlagen vollständig',
      done: readiness.documentsComplete,
      total: accepted,
      filters: { missingDocuments: 'true' },
    },
    {
      key: 'startNumber',
      label: 'Startnummer vergeben',
      done: readiness.startNumbered,
      total: accepted,
    },
    ...(readiness.waiverMode === 'off'
      ? []
      : [
          {
            key: 'waiver' as const,
            label: 'Haftverzicht erhalten',
            done: readiness.waiverReceived,
            total: accepted,
          },
        ]),
  ];
}

export const setupLabels = {
  basics: 'Eckdaten: Veranstalter und Nennzeitraum',
  classes: 'Klassen mit Preisen',
  payments: 'Zahlungsarten',
  legal: 'Rechtstexte: Datenschutz und Teilnahmebedingungen',
} as const;

export function classMeta(
  item: EventOverview['classes'][number],
  currency: string,
): string {
  const parts: string[] = [];
  if (item.waitlisted > 0) parts.push(`${item.waitlisted} auf der Warteliste`);
  if (item.revenueCents > 0)
    parts.push(`Gebühren ${formatMoney(item.revenueCents, currency)}`);
  return parts.join(' · ');
}

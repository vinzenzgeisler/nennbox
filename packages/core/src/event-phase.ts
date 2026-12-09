import type { EventPhase } from '@nennbox/contracts';
import type { Event } from './events.js';

type EventMilestone = NonNullable<EventPhase['milestone']>;
type EventMilestoneKind = EventMilestone['kind'];

export type EventPhaseInput = Pick<
  Event,
  | 'status'
  | 'registrationOpensAt'
  | 'registrationClosesAt'
  | 'startsOn'
  | 'endsOn'
>;

const MILLISECONDS_PER_DAY = 24 * 60 * 60 * 1000;

/** Calendar day of an instant in the given IANA time zone. */
export function localDay(instant: Date, timeZone: string): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(instant);
}

function daysBetween(from: string, to: string): number {
  return Math.round(
    (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) /
      MILLISECONDS_PER_DAY,
  );
}

/**
 * Where the event stands and what comes next. Pure: the lifecycle status (#249) decides,
 * dates only refine it (a published event before its opening time is still preparation;
 * a closing time in the past ends the registration even if nobody pressed "Schließen").
 */
export function deriveEventPhase(
  event: EventPhaseInput,
  now: Date,
  timeZone: string,
  participantDeleteOn: string | null = null,
): EventPhase {
  const today = localDay(now, timeZone);
  const at = (
    kind: EventMilestoneKind,
    on: string | null,
  ): EventMilestone | null =>
    on !== null && on >= today
      ? { kind, on, days: daysBetween(today, on) }
      : null;
  const instantDay = (value: string | null | undefined): string | null =>
    value ? localDay(new Date(value), timeZone) : null;
  const opensOn = instantDay(event.registrationOpensAt);
  const closesOn = instantDay(event.registrationClosesAt);
  const closesPassed =
    !!event.registrationClosesAt &&
    Date.parse(event.registrationClosesAt) <= now.getTime();
  const afterClosing = (): EventPhase => {
    if (today < event.startsOn)
      return {
        key: 'registration-closed',
        milestone: at('event-starts', event.startsOn),
      };
    if (today <= event.endsOn)
      return { key: 'event', milestone: at('event-ends', event.endsOn) };
    return { key: 'completion', milestone: null };
  };
  switch (event.status) {
    case 'archived':
      return { key: 'archived', milestone: null };
    case 'completed':
      return {
        key: 'completion',
        milestone: at('data-deletion', participantDeleteOn),
      };
    case 'closed':
      return afterClosing();
    case 'open':
      if (
        event.registrationOpensAt &&
        Date.parse(event.registrationOpensAt) > now.getTime()
      )
        return {
          key: 'preparation',
          milestone: at('registration-opens', opensOn),
        };
      if (closesPassed) return afterClosing();
      return {
        key: 'registration-open',
        milestone:
          at('registration-closes', closesOn) ??
          at('event-starts', event.startsOn),
      };
    case 'draft':
      return {
        key: 'preparation',
        milestone:
          at('registration-opens', opensOn) ??
          at('event-starts', event.startsOn),
      };
    default: {
      const exhaustive: never = event.status;
      return exhaustive;
    }
  }
}

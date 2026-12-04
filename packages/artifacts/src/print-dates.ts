export function calendarDate(value: string) {
  const day = value.slice(0, 10);
  const date = new Date(day + 'T00:00:00Z');
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(day) ||
    !Number.isFinite(date.getTime()) ||
    date.toISOString().slice(0, 10) !== day
  )
    throw new Error('Invalid print document calendar date');
  return day;
}

export function isMinor(birth: string | null | undefined, event: string) {
  if (!birth) return false;
  const birthday = calendarDate(birth);
  if (birthday > event)
    throw new Error('Participant birth date is after the event');
  const age =
    Number(event.slice(0, 4)) -
    Number(birthday.slice(0, 4)) -
    (event.slice(5) < birthday.slice(5) ? 1 : 0);
  return age < 18;
}

/** Calendar dates are literal event/person dates, never shifted by the host timezone. */
export function germanCalendarDate(value: string, numeric = false): string {
  return new Intl.DateTimeFormat('de-DE', {
    timeZone: 'UTC',
    day: numeric ? '2-digit' : 'numeric',
    month: numeric ? '2-digit' : 'long',
    year: 'numeric',
  }).format(new Date(calendarDate(value) + 'T00:00:00Z'));
}

export function generatedTimestamp(date: Date, timeZone: string): string {
  return new Intl.DateTimeFormat('de-DE', {
    timeZone,
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
    timeZoneName: 'short',
  })
    .format(date)
    .replace(', ', ' ');
}

/**
 * Texts for the participant's security question in the office view (#321).
 * Only counts and times: the answer, address and device are never stored.
 */
const part = (options: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat('de-DE', { timeZone: 'Europe/Berlin', ...options });
const dayFormat = part({ day: '2-digit', month: '2-digit' });
const timeFormat = part({ hour: '2-digit', minute: '2-digit' });

const day = (iso: string) => dayFormat.format(new Date(iso));
const time = (iso: string) => timeFormat.format(new Date(iso));

/** "12.12., 14:02–14:05"; one minute reads "12.12., 14:02"; across midnight both days are named. */
export function challengeWindow(startIso: string, endIso: string) {
  const start = `${day(startIso)}, ${time(startIso)}`;
  if (day(startIso) !== day(endIso))
    return `${start} – ${day(endIso)}, ${time(endIso)}`;
  return time(startIso) === time(endIso) ? start : `${start}–${time(endIso)}`;
}

export const CHALLENGE_LOCK_HINT =
  'Der Teilnehmer hebt die Sperre selbst auf, indem er im Teilnehmerbereich den Code per Mail anfordert und eingibt.';

export function challengeFailureTitle(
  count: number,
  startIso: string,
  endIso: string,
) {
  const answers =
    count === 1 ? '1 falsche Antwort' : `${count} falsche Antworten`;
  return `Sicherheitsabfrage: ${answers} (${challengeWindow(startIso, endIso)})`;
}

export function challengeLockTitle(count: number) {
  return `Sicherheitsabfrage gesperrt nach ${count} falschen Antworten`;
}

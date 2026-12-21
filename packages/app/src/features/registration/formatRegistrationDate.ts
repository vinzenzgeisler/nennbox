/** Registration dates are calendar dates, never local-time instants. */
export function formatRegistrationDate(value: string, locale: 'de' | 'en') {
  if (!value) return '';
  return new Intl.DateTimeFormat(locale === 'de' ? 'de-DE' : 'en-GB', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(value + 'T00:00:00.000Z'));
}

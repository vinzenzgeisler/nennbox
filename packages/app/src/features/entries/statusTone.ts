export type StatusTone = 'offen' | 'vor' | 'zu' | 'neg' | 'ab';

/** Colour family of a workflow status, from its category only. */
export function statusTone(category: string | undefined): StatusTone {
  if (category === 'accepted') return 'zu';
  if (category === 'waitlisted') return 'vor';
  if (category === 'rejected') return 'neg';
  if (category === 'withdrawn') return 'ab';
  return 'offen';
}

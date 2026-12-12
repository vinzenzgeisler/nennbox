/** Participant credentials and private responses must never be cached. */
export const noStore = (c: { header(name: string, value: string): void }) =>
  c.header('Cache-Control', 'private, no-store');

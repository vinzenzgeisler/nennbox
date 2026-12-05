import type { Context } from 'hono';

/** Translate only known domain/relational failures; never disclose database text. */
export function ticketFailure(c: Context, error: unknown): Response | null {
  if (error instanceof Error) {
    if (error.message === 'Event not found')
      return c.json({ error: 'Not found' }, 404);
    if (error.message === 'Ticket entry scope mismatch')
      return c.json({ error: 'Invalid ticket reference' }, 422);
    if (error.message === 'Invalid assignee')
      return c.json({ error: 'Invalid assignee' }, 422);
    if (error.message === 'Forbidden')
      return c.json({ error: 'Forbidden' }, 403);
  }
  // Drizzle wraps PostgreSQL errors in cause; composite tenant/scope foreign keys
  // and the entry-scope trigger intentionally conceal which reference was invalid.
  const cause =
    error && typeof error === 'object' && 'cause' in error
      ? error.cause
      : error;
  if (
    cause &&
    typeof cause === 'object' &&
    'code' in cause &&
    (cause.code === '23503' || cause.code === '23514')
  )
    return c.json({ error: 'Invalid ticket reference' }, 422);
  return null;
}

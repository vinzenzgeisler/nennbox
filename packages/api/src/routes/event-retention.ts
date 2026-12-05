import { z } from 'zod';
import { deleteEvent, assertParticipantRetentionMonths } from '@nennbox/core';
import type { ApiRoutesContext } from './context.js';

export function registerEventRetentionRoutes({
  app,
  deps,
  requireMember,
}: ApiRoutesContext): void {
  app.get('/admin/events/:eventId/retention', async (c) => {
    const guard = await requireMember(c.req.raw, 'event:read');
    if (!guard.ok) return c.json({ error: guard.error }, guard.status);
    if (!z.string().uuid().safeParse(c.req.param('eventId')).success)
      return c.json({ error: 'Not found' }, 404);
    if (!deps.eventRetention) return c.json({ error: 'Unavailable' }, 503);
    c.header('Cache-Control', 'private, no-store');
    const result = await deps.eventRetention.preview(
      guard.context,
      c.req.param('eventId'),
    );
    return result ? c.json(result) : c.json({ error: 'Not found' }, 404);
  });
  app.patch('/admin/organization/retention', async (c) => {
    const guard = await requireMember(c.req.raw, 'role:admin');
    if (!guard.ok) return c.json({ error: guard.error }, guard.status);
    const parsed = z
      .object({ participantMonths: z.number().int().min(3).max(36) })
      .strict()
      .safeParse(await c.req.json().catch(() => null));
    if (!parsed.success)
      return c.json(
        { error: 'Aufbewahrung muss zwischen 3 und 36 Monaten liegen.' },
        400,
      );
    if (!deps.eventRetention) return c.json({ error: 'Unavailable' }, 503);
    await deps.eventRetention.configure(
      guard.context,
      assertParticipantRetentionMonths(parsed.data.participantMonths),
    );
    return c.json(parsed.data);
  });
  app.delete('/admin/events/:eventId', async (c) => {
    const guard = await requireMember(c.req.raw, 'role:admin');
    if (!guard.ok) return c.json({ error: guard.error }, guard.status);
    if (!z.string().uuid().safeParse(c.req.param('eventId')).success)
      return c.json({ error: 'Not found' }, 404);
    const parsed = z
      .object({ confirmation: z.string().min(1).max(160) })
      .strict()
      .safeParse(await c.req.json().catch(() => null));
    if (!parsed.success)
      return c.json(
        { error: 'Bitte den Veranstaltungsnamen vollständig eingeben.' },
        400,
      );
    try {
      const deleted = await deleteEvent(
        guard.context,
        c.req.param('eventId'),
        parsed.data.confirmation,
        { events: deps.events },
      );
      return deleted
        ? c.json({ deleted: true })
        : c.json({ error: 'Not found' }, 404);
    } catch (error) {
      if (error instanceof Error && error.message === 'Invalid confirmation')
        return c.json(
          { error: 'Der eingegebene Name stimmt nicht überein.' },
          409,
        );
      if (
        error instanceof Error &&
        error.message === 'Accounting records prevent event deletion'
      )
        return c.json(
          {
            error:
              'Die Veranstaltung enthält Buchungsbelege und darf nicht gelöscht werden. Bitte archivieren.',
          },
          409,
        );
      throw error;
    }
  });
}

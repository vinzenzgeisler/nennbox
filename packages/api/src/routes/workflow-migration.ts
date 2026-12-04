import { z } from 'zod';
import {
  EntryWorkflowConflictError,
  validateEntryWorkflow,
  type EntryWorkflow,
} from '@nennbox/core';
import type { ApiRoutesContext } from './context.js';

const statusMapping = z.record(
  z.string().regex(/^[a-z][a-z0-9_-]{0,63}$/),
  z.string().regex(/^[a-z][a-z0-9_-]{0,63}$/),
);
export const workflowSaveOptionsSchema = z.object({
  expectedRevisionId: z.string().uuid(),
  migration: z
    .object({
      statusMapping,
      expectedAffectedEntries: z.number().int().nonnegative(),
      expectedFingerprint: z.string().regex(/^[a-f0-9]{64}$/),
    })
    .strict(),
});
export function registerWorkflowMigrationRoutes({
  app,
  deps,
  requireMember,
}: ApiRoutesContext) {
  app.post(
    '/admin/events/:eventId/registration-workflow/preview',
    async (c) => {
      const guard = await requireMember(c.req.raw, 'event:write');
      if (!guard.ok) return c.json({ error: guard.error }, guard.status);
      const parsed = z
        .object({
          workflow: z.unknown(),
          expectedRevisionId: z.string().uuid(),
          statusMapping: statusMapping.optional(),
        })
        .strict()
        .safeParse(await c.req.json().catch(() => null));
      if (!parsed.success) return c.json({ error: 'Invalid request' }, 400);
      try {
        const workflow = parsed.data.workflow as EntryWorkflow;
        let errors: string[];
        try {
          errors = validateEntryWorkflow(workflow);
        } catch {
          return c.json({ error: 'Invalid workflow' }, 400);
        }
        if (errors.length)
          return c.json({ error: 'Invalid workflow', details: errors }, 400);
        if (!deps.entryWorkflows.previewEvent)
          return c.json({ error: 'Migration preview unavailable' }, 501);
        const result = await deps.entryWorkflows.previewEvent(
          guard.context,
          c.req.param('eventId'),
          workflow,
          parsed.data.expectedRevisionId,
          parsed.data.statusMapping,
        );
        return result ? c.json(result) : c.json({ error: 'Not found' }, 404);
      } catch (error) {
        if (error instanceof EntryWorkflowConflictError)
          return c.json({ error: error.message, details: error.details }, 409);
        throw error;
      }
    },
  );
}

import { z } from 'zod';
import { legalTextKinds, legalTemplateVersion } from '@nennbox/core';
import type { ApiRoutesContext } from './context.js';

const kindSchema = z.enum(legalTextKinds);
const adoptionSchema = z
  .object({
    templateVersion: z.string().min(1).max(100),
    text: z
      .string()
      .min(1)
      .max(100_000)
      .refine(
        (text) =>
          Boolean(text.trim()) &&
          !/\{[^{}]+\}/.test(text) &&
          !text.includes('{{') &&
          !text.includes('}}'),
      ),
  })
  .strict();

export function registerLegalTextRoutes({
  app,
  deps,
  requireMember,
  resolvePublicContext,
}: ApiRoutesContext): void {
  const repository = deps.legalTexts;
  if (!repository) return;
  app.get('/admin/legal-texts', async (c) => {
    const guard = await requireMember(c.req.raw, 'organization:read');
    if (!guard.ok) return c.json({ error: guard.error }, guard.status);
    const result = await repository.list(
      guard.context,
      c.req.query('eventId'),
      c.req.query('language') === 'en' ? 'en' : 'de',
    );
    return result ? c.json(result) : c.json({ error: 'Not found' }, 404);
  });
  app.put('/admin/legal-texts/:kind', async (c) => {
    const guard = await requireMember(c.req.raw, 'organization:update');
    if (!guard.ok) return c.json({ error: guard.error }, guard.status);
    const kind = kindSchema.safeParse(c.req.param('kind'));
    const body = adoptionSchema.safeParse(await c.req.json().catch(() => null));
    if (!kind.success || !body.success)
      return c.json({ error: 'Invalid legal text' }, 400);
    const current = await repository.list(guard.context);
    const priorVersion = current?.documents.find(
      (document) => document.kind === kind.data,
    )?.adopted?.templateVersion;
    if (
      body.data.templateVersion !== legalTemplateVersion &&
      body.data.templateVersion !== priorVersion
    )
      return c.json({ error: 'Unknown template version' }, 400);
    return c.json(
      await repository.adopt(guard.context, kind.data, body.data),
      201,
    );
  });
  app.get('/public/legal-texts/:kind', async (c) => {
    const kind = kindSchema.safeParse(c.req.param('kind'));
    if (!kind.success) return c.json({ error: 'Not found' }, 404);
    const context = await resolvePublicContext(c.req.raw);
    if (!context) return c.json({ error: 'Not found' }, 404);
    const result = await repository.list(
      context,
      c.req.query('eventId'),
      c.req.query('language') === 'en' ? 'en' : 'de',
    );
    const document = result?.documents.find(
      (document) => document.kind === kind.data,
    );
    c.header('Cache-Control', 'no-store');
    c.header('X-Content-Type-Options', 'nosniff');
    return document
      ? c.json({
          kind: document.kind,
          templateVersion:
            document.adopted?.templateVersion ?? document.templateVersion,
          text: document.adopted?.text ?? document.suggestedText,
        })
      : c.json({ error: 'Not found' }, 404);
  });
}

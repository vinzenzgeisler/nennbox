import { z } from 'zod';
import {
  queueArtifactJob,
  waiverModes,
  resolveCanonicalOrigin,
  type PrintEntryFilters,
} from '@nennbox/core';
import type { ApiRoutesContext } from './context.js';

const settingsSchema = z
  .object({
    waiverText: z.string().trim().min(1).max(12000),
    stations: z
      .array(z.enum(['paperwork', 'technical', 'transponder']))
      .min(1)
      .max(3)
      .refine((values) => new Set(values).size === values.length),
    fields: z
      .array(z.enum(['startNumber', 'class', 'vehicle', 'driver', 'orgaCode']))
      .min(1)
      .max(5)
      .refine((values) => new Set(values).size === values.length),
    waiverMode: z.enum(waiverModes).optional(),
  })
  .strict();
const uuid = z.string().uuid();
const filtersSchema = z
  .object({
    classId: uuid.optional(),
    acceptanceStatus: z
      .string()
      .regex(/^[a-z][a-z0-9_-]{0,63}$/)
      .optional(),
    verificationStatus: z.enum(['unverified', 'verified']).optional(),
    paymentStatus: z
      .enum(['open', 'partially_paid', 'paid', 'not_required', 'not_relevant'])
      .optional(),
    waiverReceived: z.boolean().optional(),
    missingDocuments: z.boolean().optional(),
    search: z.string().trim().max(120).optional(),
  })
  .strict();

/** Core event print configuration and paper receipt; no module activation required. */
export function registerPrintSettingsRoutes({
  app,
  deps,
  requireMember,
}: ApiRoutesContext): void {
  app.get('/admin/events/:eventId/print-settings', async (c) => {
    const guard = await requireMember(c.req.raw, 'entry:print');
    if (!guard.ok) return c.json({ error: guard.error }, guard.status);
    const eventId = c.req.param('eventId');
    if (!uuid.safeParse(eventId).success)
      return c.json({ error: 'Not found' }, 404);
    const settings = await deps.printDocuments.getSettings(
      guard.context,
      eventId,
    );
    if (!settings) return c.json({ error: 'Not found' }, 404);
    c.header('Cache-Control', 'private, no-store');
    return c.json(settings);
  });
  app.put('/admin/events/:eventId/print-settings', async (c) => {
    const guard = await requireMember(c.req.raw, 'event:write');
    if (!guard.ok) return c.json({ error: guard.error }, guard.status);
    const eventId = c.req.param('eventId');
    if (
      !uuid.safeParse(eventId).success ||
      !(await deps.events.getById(guard.context, eventId))
    )
      return c.json({ error: 'Not found' }, 404);
    const parsed = settingsSchema.safeParse(
      await c.req.json().catch(() => null),
    );
    if (!parsed.success)
      return c.json({ error: 'Invalid print settings' }, 400);
    const saved = await deps.printDocuments.saveSettings(
      guard.context,
      eventId,
      parsed.data,
    );
    if (!saved) return c.json({ error: 'Not found' }, 404);
    return c.json(parsed.data);
  });
  app.patch('/admin/events/:eventId/entries/:entryId/waiver', async (c) => {
    const guard = await requireMember(c.req.raw, 'entry:inspect');
    if (!guard.ok) return c.json({ error: guard.error }, guard.status);
    const eventId = c.req.param('eventId'),
      entryId = c.req.param('entryId');
    if (!uuid.safeParse(eventId).success || !uuid.safeParse(entryId).success)
      return c.json({ error: 'Not found' }, 404);
    const parsed = z
      .object({ received: z.boolean() })
      .strict()
      .safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) return c.json({ error: 'Invalid receipt' }, 400);
    const found = await deps.printDocuments.markWaiver(
      guard.context,
      eventId,
      entryId,
      parsed.data.received,
    );
    if (!found) return c.json({ error: 'Not found' }, 404);
    return c.json({ waiverReceived: parsed.data.received });
  });
}

/** Artifact queue supplies tenant isolation, idempotency, expiry and batch audit. */
export function registerPrintStorageRoutes({
  app,
  deps,
  requireMember,
}: ApiRoutesContext): void {
  app.post('/admin/events/:eventId/print-documents', async (c) => {
    const guard = await requireMember(c.req.raw, 'entry:print');
    if (!guard.ok) return c.json({ error: guard.error }, guard.status);
    const eventId = c.req.param('eventId');
    if (
      !uuid.safeParse(eventId).success ||
      !(await deps.events.getById(guard.context, eventId))
    )
      return c.json({ error: 'Not found' }, 404);
    const parsed = z
      .object({
        kind: z.enum(['waiver_pdf', 'stamp_card_pdf']),
        entryId: uuid.optional(),
        entryIds: z.array(uuid).min(1).max(1000).optional(),
        acceptedOnly: z.boolean().optional(),
        filters: filtersSchema.optional(),
      })
      .strict()
      .safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) return c.json({ error: 'Invalid print request' }, 400);
    if (
      [
        parsed.data.entryId,
        parsed.data.entryIds,
        parsed.data.acceptedOnly || undefined,
        parsed.data.filters,
      ].filter((value) => value !== undefined).length > 1
    )
      return c.json({ error: 'Conflicting print scope' }, 400);
    if (
      deps.canonicalOrigin &&
      !(await resolveCanonicalOrigin(deps.canonicalOrigin, guard.context))
    )
      return c.json({ error: 'Print origin unavailable' }, 409);
    const key = c.req.header('Idempotency-Key');
    if (!key || !/^[\x21-\x7e]{1,200}$/.test(key))
      return c.json({ error: 'Idempotency-Key required' }, 400);
    const raw = parsed.data.filters;
    const filters: PrintEntryFilters = {
      ...(raw?.classId ? { classId: raw.classId } : {}),
      ...(raw?.acceptanceStatus
        ? { acceptanceStatus: raw.acceptanceStatus }
        : {}),
      ...(raw?.verificationStatus
        ? { verificationStatus: raw.verificationStatus }
        : {}),
      ...(raw?.paymentStatus ? { paymentStatus: raw.paymentStatus } : {}),
      ...(raw?.missingDocuments ? { missingDocuments: true as const } : {}),
      ...(raw?.search ? { search: raw.search } : {}),
      ...(raw?.waiverReceived !== undefined
        ? { waiverReceived: raw.waiverReceived }
        : {}),
      ...(parsed.data.entryId ? { entryId: parsed.data.entryId } : {}),
      ...(parsed.data.entryIds
        ? { entryIds: [...new Set(parsed.data.entryIds)].sort() }
        : {}),
      ...(parsed.data.acceptedOnly ? { acceptedOnly: true } : {}),
    };
    if (
      !(await deps.printDocuments.listEntries(guard.context, eventId, filters))
        .length
    )
      return c.json({ error: 'No matching entries' }, 404);
    const result = await queueArtifactJob(guard.context, deps.artifactJobs, {
      eventId,
      kind: parsed.data.kind,
      filters,
      idempotencyKey: `print:${eventId}:${key}`,
    });
    if (!result.ok) return c.json({ error: 'Idempotency-Key conflict' }, 409);
    c.header('Cache-Control', 'private, no-store');
    c.header('Location', `/admin/artifact-jobs/${result.job.id}`);
    return c.json({ jobId: result.job.id, status: result.job.status }, 202);
  });
}

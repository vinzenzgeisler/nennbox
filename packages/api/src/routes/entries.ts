import { expireCheckouts } from './entry-checkout-balance.js';
import { entryActionPermissions } from './entry-action-permissions.js';
import type { ApiRoutesContext } from './context.js';
import { registerEntryExportRoutes } from './entry-exports.js';
import { registerOverviewRoutes } from './overview.js';
import { z } from 'zod';
import { settleRefundAfterCancellation } from './refund-settlement.js';
import { registerEntryDocumentRoutes } from './documents.js';
import { registerEntryAdminActionRoutes } from './entry-admin-actions.js';
import { transitionFailure } from './entry-transition-failure.js';
import {
  EntryDriverUpdateRequest,
  EntryVehicleUpdateRequest,
} from '@nennbox/contracts';
import {
  transitionEntry,
  type EntryListQuery,
  type EntryStatusHintKey,
} from '@nennbox/core';

export function registerEntriesRoutes(context: ApiRoutesContext): void {
  const { app, deps, requireMember } = context;
  registerEntryDocumentRoutes(context);
  registerEntryExportRoutes(context);
  registerOverviewRoutes(context);
  registerEntryAdminActionRoutes(context);

  app.get('/admin/entries', async (c) => {
    const guard = await requireMember(c.req.raw, 'entry:read');
    if (!guard.ok) return c.json({ error: guard.error }, guard.status);
    const context = guard.context;
    const parsed = z
      .object({
        page: z.coerce.number().int().min(1).default(1),
        pageSize: z.coerce.number().int().min(1).max(100).default(25),
        eventId: z.string().uuid().optional(),
        classId: z.string().uuid().optional(),
        acceptanceStatus: z
          .string()
          .regex(/^[a-z][a-z0-9_-]{0,63}$/)
          .optional(),
        verificationStatus: z.enum(['unverified', 'verified']).optional(),
        paymentStatus: z
          .enum([
            'open',
            'partially_paid',
            'paid',
            'not_required',
            'not_relevant',
            'outstanding',
          ])
          .optional(),
        missingDocuments: z.literal('true').optional(),
        search: z.string().trim().max(120).optional(),
        sort: z
          .enum([
            'createdAt',
            'requestedStartNumber',
            'acceptanceStatus',
            'verificationStatus',
          ])
          .default('createdAt'),
        direction: z.enum(['asc', 'desc']).default('desc'),
      })
      .strict()
      .safeParse(Object.fromEntries(new URL(c.req.url).searchParams));
    if (!parsed.success) return c.json({ error: 'Invalid query' }, 400);
    const {
      eventId,
      classId,
      acceptanceStatus,
      verificationStatus,
      paymentStatus,
      missingDocuments,
      search,
    } = parsed.data;
    const query: EntryListQuery = {
      page: parsed.data.page,
      pageSize: parsed.data.pageSize,
      sort: parsed.data.sort,
      direction: parsed.data.direction,
      ...(eventId ? { eventId } : {}),
      ...(classId ? { classId } : {}),
      ...(acceptanceStatus ? { acceptanceStatus } : {}),
      ...(verificationStatus ? { verificationStatus } : {}),
      ...(paymentStatus ? { paymentStatus } : {}),
      ...(missingDocuments ? { missingDocuments: true as const } : {}),
      ...(search ? { search } : {}),
    };
    const result = await deps.entries.listAdmin(context, query);
    return c.json({
      items: result.items,
      page: parsed.data.page,
      pageSize: parsed.data.pageSize,
      total: result.total,
      totalPages: Math.ceil(result.total / parsed.data.pageSize),
    });
  });
  app.get('/admin/events/:eventId/entry-counts', async (c) => {
    const guard = await requireMember(c.req.raw, 'entry:read');
    if (!guard.ok) return c.json({ error: guard.error }, guard.status);
    const member = guard.context;
    const eventId = z.string().uuid().safeParse(c.req.param('eventId'));
    if (!eventId.success) return c.json({ error: 'Invalid event' }, 400);
    const counts = await deps.entries.countByStatus(member, eventId.data);
    return c.json({
      total: Object.values(counts).reduce((a, b) => a + b, 0),
      statuses: counts,
    });
  });
  app.post('/admin/entries/:entryId/transitions', async (c) => {
    const guard = await requireMember(
      c.req.raw,
      entryActionPermissions.acceptance,
    );
    if (!guard.ok) return c.json({ error: guard.error }, guard.status);
    const context = guard.context;
    const body = await c.req.json().catch(() => null);
    const parsed = z
      .object({
        requireReadyForEvent: z.string().uuid().optional(),
        transition: z.enum(['verification', 'acceptance']),
        status: z.string().min(1),
        reason: z.string().trim().max(1000).optional().default(''),
      })
      .strict()
      .safeParse(body);
    if (!parsed.success) return c.json({ error: 'Invalid request' }, 400);
    if (!parsed.data.reason.trim())
      return c.json({ error: 'reason_required' }, 422);
    try {
      const result = await transitionEntry(
        context,
        c.req.param('entryId'),
        parsed.data.transition,
        parsed.data.status,
        context.subject
          ? `${context.subject.issuer}#${context.subject.subject}`
          : context.correlationId,
        parsed.data.reason,
        {
          entries: deps.entries,
          workflows: deps.entryWorkflows,
        },
        parsed.data.requireReadyForEvent
          ? { eventId: parsed.data.requireReadyForEvent }
          : undefined,
      );
      if (!result) return c.json({ error: 'Not found' }, 404);
      await expireCheckouts(deps, context, result.adminDetails?.invoice?.id);
      const refund =
        parsed.data.transition === 'acceptance'
          ? await settleRefundAfterCancellation(
              deps,
              context,
              c.req.param('entryId'),
            )
          : null;
      const invoice = result.adminDetails?.invoice;
      return c.json(
        refund && invoice
          ? {
              ...result,
              adminDetails: {
                ...result.adminDetails,
                invoice: {
                  ...invoice,
                  refundIntent: {
                    status: refund.status,
                    percent: refund.percent,
                    refundedCents: refund.refundedCents,
                    failure: refund.failure,
                  },
                },
              },
            }
          : result,
      );
    } catch (error) {
      const failure = transitionFailure(error);
      return c.json(failure.body, failure.status);
    }
  });
  app.post(
    '/admin/entries/:entryId/status-dimensions/:dimension/transitions',
    async (c) => {
      const guard = await requireMember(c.req.raw, 'entry:inspect');
      if (!guard.ok) return c.json({ error: guard.error }, guard.status);
      const context = guard.context;
      const dimension = z
        .enum(['technical_inspection', 'waiver'])
        .safeParse(c.req.param('dimension'));
      const parsed = z
        .object({
          status: z.string().regex(/^[a-z][a-z0-9_-]{0,63}$/),
          reason: z.string().trim().max(1000),
        })
        .strict()
        .safeParse(await c.req.json().catch(() => null));
      if (!dimension.success || !parsed.success)
        return c.json({ error: 'Invalid status transition' }, 400);
      const actor = context.subject
        ? `${context.subject.issuer}|${context.subject.subject}`
        : 'unknown';
      try {
        const updated = await deps.entryStatusDimensions.transition(
          context,
          c.req.param('entryId'),
          dimension.data,
          parsed.data.status,
          actor,
          parsed.data.reason,
        );
        return updated === null
          ? c.json({ error: 'Not found' }, 404)
          : c.json({ updated });
      } catch {
        return c.json({ error: 'Invalid status transition' }, 400);
      }
    },
  );
  app.put('/admin/entries/:entryId/status-hints', async (c) => {
    const guard = await requireMember(c.req.raw, 'entry:write');
    if (!guard.ok) return c.json({ error: guard.error }, guard.status);
    const context = guard.context;
    const parsed = z
      .object({
        hints: z
          .object({
            double_starter: z.boolean().optional(),
            passenger: z.boolean().optional(),
            late_entry: z.boolean().optional(),
          })
          .strict()
          .refine((value) => Object.keys(value).length > 0),
        reason: z.string().trim().max(1000),
      })
      .strict()
      .safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) return c.json({ error: 'Invalid status hints' }, 400);
    const actor = context.subject
      ? `${context.subject.issuer}|${context.subject.subject}`
      : 'unknown';
    const updated = await deps.entryStatusDimensions.updateHints(
      context,
      c.req.param('entryId'),
      parsed.data.hints as Partial<Record<EntryStatusHintKey, boolean>>,
      actor,
      parsed.data.reason,
    );
    return updated
      ? c.json({ updated: true })
      : c.json({ error: 'Not found' }, 404);
  });
  app.get('/admin/entries/:entryId/messages', async (c) => {
    const guard = await requireMember(c.req.raw, 'entry:read');
    if (!guard.ok) return c.json({ error: guard.error }, guard.status);
    const context = guard.context;
    const entryId = z.string().uuid().safeParse(c.req.param('entryId'));
    if (!entryId.success) return c.json({ error: 'Invalid entry' }, 400);
    const items = await deps.entryDetails.listMessages(context, entryId.data);
    return items ? c.json({ items }) : c.json({ error: 'Not found' }, 404);
  });
  for (const subject of ['driver', 'vehicle'] as const) {
    app.patch(`/admin/entries/:entryId/${subject}`, async (c) => {
      const guard = await requireMember(c.req.raw, 'entry:write');
      if (!guard.ok) return c.json({ error: guard.error }, guard.status);
      const context = guard.context;
      const entryId = z.string().uuid().safeParse(c.req.param('entryId'));
      const body = await c.req.json().catch(() => null);
      const parsed = (
        subject === 'driver'
          ? EntryDriverUpdateRequest
          : EntryVehicleUpdateRequest
      ).safeParse(body);
      if (!entryId.success || !parsed.success)
        return c.json({ error: 'Invalid request' }, 400);
      const actor = context.subject
        ? `${context.subject.issuer}#${context.subject.subject}`
        : context.correlationId;
      const result =
        subject === 'driver'
          ? await deps.entryDetails.updateDriver(
              context,
              entryId.data,
              parsed.data as import('@nennbox/core').EntryDriverPatch,
              actor,
            )
          : await deps.entryDetails.updateVehicle(
              context,
              entryId.data,
              parsed.data as import('@nennbox/core').EntryVehiclePatch,
              actor,
            );
      if (result === 'not_found') return c.json({ error: 'Not found' }, 404);
      // The person is shared with other registrations; nothing was written.
      if (result === 'person_shared')
        return c.json({ error: 'person_shared' }, 409);
      const entry = await deps.entries.getById(context, entryId.data);
      return entry ? c.json(entry) : c.json({ error: 'Not found' }, 404);
    });
  }
}

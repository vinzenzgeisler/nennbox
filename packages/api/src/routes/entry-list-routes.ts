import { z } from 'zod';
import type { EntryListQuery } from '@nennbox/core';
import type { ApiRoutesContext } from './context.js';
import { parseEntryListQuery } from './entry-list-query.js';

export function registerEntryListRoutes({
  app,
  deps,
  requireMember,
}: ApiRoutesContext): void {
  app.get('/admin/entries', async (c) => {
    const guard = await requireMember(c.req.raw, 'entry:read');
    if (!guard.ok) return c.json({ error: guard.error }, guard.status);
    const context = guard.context;
    const parsed = parseEntryListQuery(c.req.url);
    if (!parsed.success) return c.json({ error: 'Invalid query' }, 400);
    const {
      eventId,
      classId,
      acceptanceStatus,
      verificationStatus,
      paymentStatus,
      missingDocuments,
      pendingChanges,
      waiverReceived,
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
      ...(pendingChanges ? { pendingChanges: true as const } : {}),
      ...(search ? { search } : {}),
      ...(waiverReceived !== undefined
        ? { waiverReceived: waiverReceived === 'true' }
        : {}),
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
}

import type { Hono } from 'hono';
import { matchedRoutes } from 'hono/route';
import type {
  EventAccessKind,
  EventAccessResolver,
  RequestContext,
} from '@nennbox/core';

const roots: Record<string, EventAccessKind> = {
  events: 'event',
  entries: 'entry',
  invoices: 'invoice',
  payments: 'payment',
  'entry-changes': 'change',
  'message-campaigns': 'campaign',
  tickets: 'ticket',
  'artifact-jobs': 'artifact',
  'payment-refund-intents': 'refundIntent',
};
const fields: Record<string, EventAccessKind> = {
  eventId: 'event',
  entryId: 'entry',
  entryIds: 'entry',
  classId: 'class',
  classIds: 'class',
  invoiceId: 'invoice',
  invoiceIds: 'invoice',
  paymentId: 'payment',
  campaignId: 'campaign',
  templateId: 'template',
  documentId: 'document',
  registrationGroupId: 'group',
  groupId: 'group',
  requireReadyForEvent: 'event',
};

/** No handler is trusted to opt in: this boundary precedes every admin route. */
export async function allowsAdminEventScope(
  ctx: RequestContext,
  request: Request,
  events: EventAccessResolver,
  template?: string,
): Promise<boolean> {
  if (ctx.eventIds === undefined) return true;
  if (!ctx.eventIds.length) return false;
  const url = new URL(request.url);
  const parts = url.pathname.split('/').filter(Boolean).map(decodeURIComponent);
  if (parts[0] !== 'admin') return false;
  if (template) {
    const known = new Set([
      'eventId',
      'entryId',
      'classId',
      'invoiceId',
      'paymentId',
      'changeId',
      'campaignId',
      'jobId',
      'intentId',
      'groupId',
      'documentId',
      'objectId',
      'slug',
      'left',
      'right',
      'dimension',
      'moduleId',
      'action',
      'key',
    ]);
    for (const match of template.matchAll(/:([a-zA-Z][a-zA-Z0-9]*)/g))
      if (
        !known.has(match[1]!) &&
        !(match[1] === 'id' && parts[1] === 'tickets')
      )
        return false;
  }
  const read = request.method === 'GET' || request.method === 'HEAD';
  if (read && parts.length === 2 && ['session', 'events'].includes(parts[1]!))
    return true;
  // Ticket collections are filtered in their repository, including unread totals.
  const ticketCollection =
    parts[1] === 'tickets' && (parts.length === 2 || parts[2] === 'unread');
  const entryCollection = parts.length === 2 && parts[1] === 'entries' && read;
  const resources: { kind: EventAccessKind; id: string }[] = [];
  if (entryCollection) {
    // listAdmin filters both items and totals by the persisted event grant.
  } else if (ticketCollection) {
    if (!read && !(parts.length === 2 && request.method === 'POST'))
      return false;
  } else {
    const kind = roots[parts[1]!];
    if (!kind || !parts[2]) return false;
    if (kind === 'event' && parts[2] === 'by-slug' && parts[3]) {
      resources.push({ kind: 'slug', id: parts[3] });
    } else resources.push({ kind, id: parts[2] });
    // Secondary resource IDs must belong to the same event, not merely this tenant.
    const nested: Record<string, EventAccessKind> = {
      classes: 'class',
      entries: 'entry',
      'registration-groups': 'group',
      documents: 'document',
      'registration-form-uploads': 'upload',
    };
    for (let i = 3; i < parts.length - 1; i++) {
      const secondary = nested[parts[i]!];
      if (secondary) resources.push({ kind: secondary, id: parts[++i]! });
      else if (parts[i] === 'duplicate-pairs') {
        resources.push(
          { kind: 'entry', id: parts[i + 1]! },
          { kind: 'entry', id: parts[i + 2]! },
        );
        i += 2;
      }
    }
  }
  const collect = (value: unknown, key: string): boolean => {
    if (value === null || value === undefined) return true;
    if (key === 'ruleId')
      return ['missingDocuments', 'paymentOpen'].includes(value as string);
    if (
      key === 'id' &&
      parts.includes('templates') &&
      typeof value === 'string'
    ) {
      resources.push({ kind: 'template', id: value });
      return true;
    }
    const kind = fields[key];
    if (kind) {
      const ids = Array.isArray(value) ? value : [value];
      if (!ids.every((id) => typeof id === 'string')) return false;
      resources.push(...ids.map((id) => ({ kind, id: id as string })));
      return true;
    }
    // Unclassified references never silently inherit the URL's event authority.
    if (/(?:Id|Ids)$/.test(key) || key === 'id') return false;
    if (Array.isArray(value)) return value.every((item) => collect(item, ''));
    if (typeof value === 'object')
      return Object.entries(value).every(([k, v]) => collect(v, k));
    return true;
  };
  for (const [key, value] of url.searchParams)
    if (!collect(value, key)) return false;
  if (!read) {
    const body: unknown = await request
      .clone()
      .json()
      .catch(() => null);
    if (!collect(body, '')) return false;
    // Event staff may not save organization-wide message templates.
    if (
      parts.includes('templates') &&
      !parts.includes('preview') &&
      (body as { eventId?: unknown } | null)?.eventId !== parts[2]
    )
      return false;
  }
  if (resources.length > 1000) return false;
  if (!resources.length) return (ticketCollection || entryCollection) && read;
  if (!events.resolveAccessEvent) return false;
  let primaryEvent: string | undefined;
  for (const resource of resources) {
    const eventId = await events.resolveAccessEvent(ctx, resource);
    if (!eventId || !ctx.eventIds.includes(eventId)) return false;
    if (primaryEvent && eventId !== primaryEvent) return false;
    primaryEvent = eventId;
  }
  return true;
}

export function installAdminEventScope(
  app: Hono,
  resolve: (request: Request) => Promise<RequestContext | null>,
  events: EventAccessResolver,
): void {
  app.use('/admin/*', async (c, next) => {
    try {
      const ctx = await resolve(c.req.raw);
      const template = matchedRoutes(c)
        .filter((route) => route.method !== 'ALL')
        .at(-1)?.path;
      if (
        ctx?.eventIds !== undefined &&
        (!template ||
          !(await allowsAdminEventScope(ctx, c.req.raw, events, template)))
      )
        return c.json({ error: 'Not found' }, 404);
    } catch {
      return c.json({ error: 'Not found' }, 404);
    }
    await next();
  });
}

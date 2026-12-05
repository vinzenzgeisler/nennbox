import type { RequestContext } from './context.js';
import type { Event, EventRepository } from './events.js';

/** Retention erasure is a separate system operation, never an ordinary event edit. */
export class ArchivedEventError extends Error {
  constructor() {
    super('Archived event is read-only');
    this.name = 'ArchivedEventError';
  }
}

export type EventMutationTarget = {
  kind: 'event' | 'entry' | 'invoice' | 'payment' | 'change' | 'campaign';
  id: string;
};

/** Preflight before external effects; repositories must also serialize their writes. */
export async function assertEventMutationWritable(
  ctx: RequestContext,
  target: EventMutationTarget,
  events: EventRepository,
): Promise<void> {
  if (!events.getMutationEvent)
    throw new Error('Event mutation guard unavailable');
  const event = await events.getMutationEvent(ctx, target);
  if (event) assertEventWritable(event);
}

export function assertEventWritable(event: Pick<Event, 'status'>): void {
  if (event.status === 'archived') throw new ArchivedEventError();
}

export async function deleteEvent(
  ctx: RequestContext,
  eventId: string,
  confirmation: string,
  deps: { events: EventRepository },
): Promise<boolean> {
  if (!ctx.permissions.has('role:admin')) throw new Error('Forbidden');
  const event = await deps.events.getById(ctx, eventId);
  if (!event) return false;
  if (confirmation !== event.name) throw new Error('Invalid confirmation');
  if (!deps.events.delete) throw new Error('Event deletion unavailable');
  return deps.events.delete(ctx, eventId, confirmation);
}

import type {
  ParticipantLocale,
  AuthorTranslations,
  EventContentTranslations,
} from '@nennbox/contracts';
import { validateEventInput } from './event-validation.js';
export { validateEventInput } from './event-validation.js';
import { assertEventWritable } from './event-archive.js';
export {
  assertEventWritable,
  assertEventMutationWritable,
  ArchivedEventError,
  deleteEvent,
} from './event-archive.js';
export type { EventMutationTarget } from './event-archive.js';
import { validateClass } from './event-class-validation.js';
export { validateClass } from './event-class-validation.js';
import { OrganizationId } from './context.js';
import { RequestContext } from './context.js';
import type { PassengerMode } from './passengers.js';

import type { EventAccessResolver } from './event-access.js';
export interface EventRepository extends EventAccessResolver {
  /** Tenant-scoped preflight for operational mutation entry points. */
  getMutationEvent?(
    ctx: RequestContext,
    target: import('./event-archive.js').EventMutationTarget,
  ): Promise<Pick<Event, 'status'> | null>;
  listByOrganization(ctx: RequestContext): Promise<unknown[]>;
  delete?(
    ctx: RequestContext,
    eventId: string,
    confirmation: string,
  ): Promise<boolean>;
  getById(ctx: RequestContext, eventId: string): Promise<Event | null>;
  getPublicBySlug?(
    ctx: RequestContext,
    slug: string,
    now: Date,
  ): Promise<(Event & { classes: EventClass[] }) | null>;
  create?(ctx: RequestContext, input: EventInput): Promise<Event>;
  update?(
    ctx: RequestContext,
    eventId: string,
    patch: EventPatch,
  ): Promise<Event | null>;
  transition?(
    ctx: RequestContext,
    eventId: string,
    from: EventStatus,
    status: EventStatus,
    now: Date,
  ): Promise<Event | null>;
}

export interface Event {
  id: string;
  organizationId: OrganizationId;
  slug: string;
  orgaCodePrefix?: string | null;
  name: string;
  organizerName?: string | null;
  organizerAddress?: string | null;
  arrivalNotes?: string | null;
  paddockNotes?: string | null;
  languages?: ParticipantLocale[] | undefined;
  translations?: EventContentTranslations | undefined;
  startsOn: string;
  endsOn: string;
  status: EventStatus;
  registrationOpensAt: string | null;
  registrationClosesAt: string | null;
  openedAt: string | null;
  closedAt: string | null;
  archivedAt: string | null;
}

export type EventStatus =
  'draft' | 'open' | 'closed' | 'completed' | 'archived';

export interface EventInput {
  slug: string;
  orgaCodePrefix?: string | null;
  name: string;
  organizerName?: string | null;
  organizerAddress?: string | null;
  arrivalNotes?: string | null;
  paddockNotes?: string | null;
  languages?: ParticipantLocale[] | undefined;
  translations?: EventContentTranslations | undefined;
  startsOn: string;
  endsOn: string;
  registrationOpensAt?: string | null;
  registrationClosesAt?: string | null;
}

export type EventPatch = Partial<EventInput>;

export type VehicleType = 'car' | 'motorcycle' | 'kart' | 'other';

export interface EventClass {
  id: string;
  organizationId: OrganizationId;
  eventId: string;
  name: string;
  translations?: AuthorTranslations | undefined;
  code: string;
  vehicleType: VehicleType;
  sortOrder: number;
  maxParticipants: number | null;
  allowsMultipleStarts?: boolean | undefined;
  minDisplacementCc?: number | null | undefined;
  maxDisplacementCc?: number | null | undefined;
  minYear?: number | null | undefined;
  maxYear?: number | null | undefined;
  closed: boolean;
  passengerMode: PassengerMode;
}

export type EventClassInput = Omit<
  EventClass,
  'id' | 'organizationId' | 'eventId' | 'passengerMode'
> & { passengerMode?: PassengerMode };

export interface EventClassRepository {
  listByEvent(ctx: RequestContext, eventId: string): Promise<EventClass[]>;
  create(
    ctx: RequestContext,
    eventId: string,
    input: EventClassInput,
  ): Promise<EventClass>;
  update(
    ctx: RequestContext,
    eventId: string,
    classId: string,
    patch: Partial<EventClassInput>,
  ): Promise<EventClass | null>;
}

export function canRegister(
  event: Pick<Event, 'status' | 'registrationOpensAt' | 'registrationClosesAt'>,
  eventClass: Pick<EventClass, 'closed'>,
  now = new Date(),
): boolean {
  const time = now.getTime();
  return (
    event.status === 'open' &&
    !eventClass.closed &&
    (event.registrationOpensAt === null ||
      time >= Date.parse(event.registrationOpensAt)) &&
    (event.registrationClosesAt === null ||
      time < Date.parse(event.registrationClosesAt))
  );
}

const eventTransitions: Record<EventStatus, readonly EventStatus[]> = {
  draft: ['open'],
  open: ['closed'],
  closed: ['open', 'completed'],
  completed: ['archived'],
  archived: [],
};

export function assertEventTransition(
  from: EventStatus,
  to: EventStatus,
): void {
  if (!eventTransitions[from].includes(to))
    throw new Error(`Invalid event transition: ${from} -> ${to}`);
}

export async function getEvent(
  ctx: RequestContext,
  eventId: string,
  deps: { events: EventRepository },
): Promise<Event | null> {
  if (!ctx.permissions.has('event:read')) throw new Error('Forbidden');
  return deps.events.getById(ctx, eventId);
}

export async function createEvent(
  ctx: RequestContext,
  input: EventInput,
  deps: { events: EventRepository },
): Promise<Event> {
  if (!ctx.permissions.has('event:write')) throw new Error('Forbidden');
  validateEventInput(input);
  if (!deps.events.create) throw new Error('Event creation unavailable');
  return deps.events.create(ctx, input);
}

export async function updateEvent(
  ctx: RequestContext,
  eventId: string,
  patch: EventPatch,
  deps: { events: EventRepository },
): Promise<Event | null> {
  if (!ctx.permissions.has('event:write')) throw new Error('Forbidden');
  const current = await deps.events.getById(ctx, eventId);
  if (!current) return null;
  assertEventWritable(current);
  validateEventInput(patch, true);
  validateEventInput({ ...current, ...patch });
  if (!deps.events.update) throw new Error('Event updates unavailable');
  return deps.events.update(ctx, eventId, patch);
}

export async function transitionEvent(
  ctx: RequestContext,
  eventId: string,
  status: EventStatus,
  now: Date,
  deps: { events: EventRepository },
): Promise<Event | null> {
  if (!ctx.permissions.has('event:write')) throw new Error('Forbidden');
  const event = await deps.events.getById(ctx, eventId);
  if (!event) return null;
  assertEventTransition(event.status, status);
  if (status === 'completed' && event.endsOn >= now.toISOString().slice(0, 10))
    throw new Error(
      'Invalid event transition: Die Veranstaltung kann erst nach ihrem Ende abgeschlossen werden.',
    );
  if (!deps.events.transition) throw new Error('Event transitions unavailable');
  if (
    status === 'open' &&
    event.registrationClosesAt &&
    Date.parse(event.registrationClosesAt) <= now.getTime()
  )
    throw new Error(
      'Invalid event transition: Nennschluss liegt in der Vergangenheit. Bitte zuerst verlängern oder entfernen.',
    );
  const result = await deps.events.transition(
    ctx,
    eventId,
    event.status,
    status,
    now,
  );
  if (!result)
    throw new Error(
      'Invalid event transition: Veranstaltung wurde gleichzeitig geändert. Bitte neu laden.',
    );
  return result;
}

export async function getPublicEvent(
  ctx: RequestContext,
  slug: string,
  now: Date,
  deps: { events: EventRepository },
): Promise<(Event & { classes: EventClass[] }) | null> {
  const event = (await deps.events.getPublicBySlug?.(ctx, slug, now)) ?? null;
  return event &&
    event.status === 'open' &&
    event.classes.some((item) => canRegister(event, item, now))
    ? event
    : null;
}

export async function createEventClass(
  ctx: RequestContext,
  eventId: string,
  input: EventClassInput,
  deps: { events: EventRepository; classes: EventClassRepository },
): Promise<EventClass> {
  if (!ctx.permissions.has('class:write')) throw new Error('Forbidden');
  validateClass(input);
  const event = await deps.events.getById(ctx, eventId);
  if (!event) throw new Error('Not found');
  assertEventWritable(event);
  return deps.classes.create(ctx, eventId, input);
}

export async function updateEventClass(
  ctx: RequestContext,
  eventId: string,
  classId: string,
  patch: Partial<EventClassInput>,
  deps: { events: EventRepository; classes: EventClassRepository },
): Promise<EventClass | null> {
  if (!ctx.permissions.has('class:write')) throw new Error('Forbidden');
  const event = await deps.events.getById(ctx, eventId);
  if (!event) return null;
  assertEventWritable(event);
  validateClass(patch, true);
  return deps.classes.update(ctx, eventId, classId, patch);
}

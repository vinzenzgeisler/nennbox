import {
  organizationId,
  type Event,
  type EventClass,
  type EventStatus,
} from '@nennbox/core';
import { events } from './schema/organization.js';
export function mapEvent(row: typeof events.$inferSelect): Event {
  return {
    id: row.id,
    organizationId: organizationId(row.organizationId),
    slug: row.slug,
    orgaCodePrefix: row.orgaCodePrefix,
    name: row.name,
    languages: row.languages,
    translations: row.translations,
    ...(row.organizerName !== null ? { organizerName: row.organizerName } : {}),
    ...(row.organizerAddress !== null
      ? { organizerAddress: row.organizerAddress }
      : {}),
    ...(row.arrivalNotes !== null ? { arrivalNotes: row.arrivalNotes } : {}),
    ...(row.paddockNotes !== null ? { paddockNotes: row.paddockNotes } : {}),
    startsOn: row.startsOn,
    endsOn: row.endsOn,
    status: row.status as EventStatus,
    registrationOpensAt: row.registrationOpensAt?.toISOString() ?? null,
    registrationClosesAt: row.registrationClosesAt?.toISOString() ?? null,
    openedAt: row.openedAt?.toISOString() ?? null,
    closedAt: row.closedAt?.toISOString() ?? null,
    archivedAt: row.archivedAt?.toISOString() ?? null,
  };
}

/** Unpublished author text/status is never included in participant-facing projections. */
export function withoutAuthorTranslations<T extends { translations?: unknown }>(
  record: T,
): Omit<T, 'translations'> {
  const view = { ...record };
  delete view.translations;
  return view;
}

export function publicEventView(
  event: Event,
  classes: EventClass[],
): Event & { classes: EventClass[] } {
  return {
    ...withoutAuthorTranslations(event),
    classes: classes.map(withoutAuthorTranslations),
  };
}

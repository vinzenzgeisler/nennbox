import type { View } from './navigationRegistry.js';
import {
  buildAdminRoute,
  navigateAdmin,
  parseAdminRoute,
  readAdminRoute,
} from './adminRoute.js';
export function navigateEvent(
  id: string,
  events: Array<{ id: string; slug: string }>,
) {
  const event = events.find((item) => item.id === id);
  if (event)
    navigateAdmin(
      buildAdminRoute({
        eventSlug: event.slug,
        view: readAdminRoute()?.view ?? 'entries',
      }),
    );
}
export function entriesRootUrl() {
  const route = readAdminRoute();
  if (!route) return '/app';
  if (route.view === 'entries' && !route.entryId)
    return window.location.pathname + window.location.search;
  const stored: unknown = window.history.state?.nbEntryList;
  if (typeof stored === 'string') {
    const url = new URL(stored, window.location.origin);
    const list = parseAdminRoute(url.pathname);
    if (
      url.origin === window.location.origin &&
      list?.eventSlug === route.eventSlug &&
      list.view === 'entries' &&
      !list.entryId
    )
      return url.pathname + url.search;
  }
  return buildAdminRoute({ eventSlug: route.eventSlug, view: 'entries' });
}
export const navigateEntriesRoot = () => navigateAdmin(entriesRootUrl());

export function viewRootUrl(view: View, eventSlug: string, eventId: string) {
  if (view === 'entries') return entriesRootUrl();
  // Retain the opaque event context used by the existing payment workspace.
  return (
    buildAdminRoute({ eventSlug, view }) +
    (view === 'payments' ? '?eventId=' + encodeURIComponent(eventId) : '')
  );
}

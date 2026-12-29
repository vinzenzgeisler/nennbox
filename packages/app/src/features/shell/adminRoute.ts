import type { View } from './navigationRegistry.js';
import { entrySearchBackSettled } from '../entries/entrySearchHistory.js';

export type AdminRoute = {
  eventSlug: string;
  view: View;
  entryId?: string;
  section?: string;
  tab?: string;
};
const areas: Record<string, View> = {
  overview: 'overview',
  entries: 'entries',
  payments: 'payments',
  messages: 'messages',
  tickets: 'tickets',
  documents: 'exports',
  settings: 'account',
};
const tabs = ['overview', 'documents', 'messages', 'history'];
export function parseAdminRoute(
  pathname: string,
  search = '',
): AdminRoute | null {
  try {
    const match = pathname.match(
      /^\/app\/events\/([^/]+)\/([^/]+)(?:\/([^/]+))?\/?$/,
    );
    if (!match) return null;
    const eventSlug = decodeURIComponent(match[1]!);
    const area = match[2]!;
    const child = match[3] && decodeURIComponent(match[3]);
    const view = areas[area];
    if (
      !view ||
      [...(eventSlug + (child ?? ''))].some(
        (char) =>
          char === '/' || char.charCodeAt(0) === 92 || char.charCodeAt(0) < 32,
      )
    )
      return null;
    if (child && area !== 'entries' && area !== 'settings') return null;
    const tab = new URLSearchParams(search).get('tab');
    return {
      eventSlug,
      view:
        area === 'settings' &&
        ['setup', 'workflow', 'modules'].includes(child ?? '')
          ? (child as View)
          : view,
      ...(area === 'entries' && child ? { entryId: child } : {}),
      ...(area === 'settings' && child ? { section: child } : {}),
      ...(tab && tabs.includes(tab) ? { tab } : {}),
    };
  } catch {
    return null;
  }
}
export function buildAdminRoute(route: AdminRoute): string {
  const settings = ['account', 'setup', 'workflow', 'modules'].includes(
    route.view,
  );
  const area = settings
    ? 'settings'
    : route.view === 'exports'
      ? 'documents'
      : route.view;
  const child = settings
    ? (route.section ?? (route.view === 'account' ? '' : route.view))
    : route.view === 'entries'
      ? route.entryId
      : '';
  const path =
    '/app/events/' +
    encodeURIComponent(route.eventSlug) +
    '/' +
    area +
    (child ? '/' + encodeURIComponent(child) : '');
  return (
    path +
    (route.entryId && route.tab && route.tab !== 'overview'
      ? '?tab=' + encodeURIComponent(route.tab)
      : '')
  );
}
export function readAdminRoute() {
  if (typeof window === 'undefined') return null;
  return parseAdminRoute(window.location.pathname, window.location.search);
}
export function navigateAdmin(url: string, replace = false) {
  const pendingSearch = entrySearchBackSettled();
  if (pendingSearch) {
    void pendingSearch.then(() => navigateAdmin(url, replace));
    return;
  }
  if (
    url ===
    window.location.pathname + window.location.search + window.location.hash
  )
    return;
  const state = { ...window.history.state };
  delete state.nbEntrySearch;
  window.history[replace ? 'replaceState' : 'pushState'](state, '', url);
  window.dispatchEvent(new Event('nennbox:navigate'));
}

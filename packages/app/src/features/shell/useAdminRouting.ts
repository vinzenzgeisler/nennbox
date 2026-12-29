import { useCallback, useEffect, useMemo, useState } from 'react';
import type { EntryResponse as Entry } from '@nennbox/contracts';
import { EntryResponse } from '@nennbox/contracts';
import { adminFetch } from '../../auth.js';
import { buildAdminRoute, navigateAdmin } from './adminRoute.js';
import { useAdminRoute } from './useAdminRoute.js';
import type { ShellEvent } from './entryWorkspacePreferences.js';
import {
  settingsSections,
  readSettingsLocation,
} from '../team/settingsIndex.js';
import { initialShellView } from './shellLocation.js';

type Options = {
  events: ShellEvent[];
  loaded: boolean;
  selectedEvent: string;
  changeEvent: (id: string, restore?: boolean) => void;
  selectedEntry: Entry | null;
  setSelectedEntry: (entry: Entry | null) => void;
  setDetailOpen: (open: boolean) => void;
  setPreviewOpen: (open: boolean) => void;
};
/** The URL is authoritative. Server responses, never the link, authorize a record. */
export function useAdminRouting(options: Options) {
  const route = useAdminRoute();
  const {
    events,
    loaded,
    selectedEvent,
    changeEvent,
    selectedEntry,
    setSelectedEntry,
    setDetailOpen,
    setPreviewOpen,
  } = options;
  const [failure, setFailure] = useState<{
    path: string;
    code: '403' | '404' | '500';
  } | null>(null);
  const path = window.location.pathname;
  const event = route
    ? events.find((item) => item.slug === route.eventSlug)
    : undefined;
  const invalid =
    !!route?.section &&
    !settingsSections.some((item) => item.id === route.section);
  useEffect(() => {
    if (!loaded || !events.length || path !== window.location.pathname) return;
    if (!route) {
      if (['/app', '/app/', '/admin', '/app/tickets'].includes(path)) {
        const current = events.find((item) => item.id === selectedEvent);
        if (current)
          navigateAdmin(
            buildAdminRoute({
              eventSlug: current.slug,
              view: initialShellView(
                path === '/app/tickets' ? 'tickets' : 'entries',
              ),
              ...(window.location.hash.startsWith('#settings/') ||
              window.location.hash.startsWith('#legal-texts')
                ? { section: readSettingsLocation().section }
                : {}),
            }) +
              window.location.search +
              window.location.hash,
            true,
          );
      }
      return;
    }
    if (!event || invalid) return;
    if (event.id !== selectedEvent) {
      changeEvent(event.id, true);
      return;
    }
    if (!route.entryId) {
      setDetailOpen(false);
      return;
    }
    if (
      selectedEntry?.id === route.entryId &&
      selectedEntry.eventId === event.id
    ) {
      setDetailOpen(true);
      setPreviewOpen(false);
      return;
    }
    const controller = new AbortController();
    void adminFetch('/admin/entries/' + encodeURIComponent(route.entryId), {
      credentials: 'same-origin',
      cache: 'no-store',
      signal: controller.signal,
    })
      .then(async (response) => {
        if (!response.ok) {
          if (!controller.signal.aborted)
            setFailure({
              path,
              code:
                response.status === 403
                  ? '403'
                  : response.status === 404
                    ? '404'
                    : '500',
            });
          return;
        }
        const entry = EntryResponse.parse(await response.json());
        if (controller.signal.aborted) return;
        if (entry.eventId !== event.id) {
          setFailure({ path, code: '404' });
          return;
        }
        setSelectedEntry(entry);
        setDetailOpen(true);
        setPreviewOpen(false);
      })
      .catch(() => {
        if (!controller.signal.aborted) setFailure({ path, code: '500' });
      });
    return () => controller.abort();
  }, [
    loaded,
    events,
    selectedEvent,
    changeEvent,
    route,
    event,
    invalid,
    path,
    selectedEntry,
    setSelectedEntry,
    setDetailOpen,
    setPreviewOpen,
  ]);
  const entryId = route?.entryId;
  const open = useCallback(
    (entry: Entry | null) => {
      const current = events.find((item) => item.id === entry?.eventId);
      if (entry && current) {
        if (entryId === entry.id && route?.eventSlug === current.slug) return;
        if (!entryId)
          window.history.replaceState(
            {
              ...window.history.state,
              nbEntryList: window.location.pathname + window.location.search,
            },
            '',
          );
        setDetailOpen(true);
        setPreviewOpen(false);
        // A detail URL never contains a participant name from a list search.
        navigateAdmin(
          buildAdminRoute({
            eventSlug: current.slug,
            view: 'entries',
            entryId: entry.id,
          }),
        );
      }
    },
    [events, entryId, route?.eventSlug, setDetailOpen, setPreviewOpen],
  );
  const error =
    loaded &&
    ((route && (!event || invalid)) ||
      (!route &&
        path.startsWith('/app/') &&
        !['/app/', '/app/tickets'].includes(path)))
      ? '404'
      : failure?.path === path
        ? failure.code
        : null;
  const resolving =
    !!route &&
    !error &&
    (!loaded ||
      !event ||
      selectedEvent !== event.id ||
      (!!route.entryId && selectedEntry?.id !== route.entryId));
  return useMemo(() => ({ open, error, resolving }), [open, error, resolving]);
}

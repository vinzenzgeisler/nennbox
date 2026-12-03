import {
  useEffect,
  type Dispatch,
  type SetStateAction,
  type RefObject,
} from 'react';
import { adminFetch } from '../../auth.js';
import {
  parseShellEvents,
  type ShellEvent,
} from './entryWorkspacePreferences.js';
export function useLoadShellEvents(
  setEvents: Dispatch<SetStateAction<ShellEvent[]>>,
  setSelectedEvent: Dispatch<SetStateAction<string>>,
  activeEvent: RefObject<string>,
  setEventsLoaded: Dispatch<SetStateAction<boolean>>,
) {
  useEffect(() => {
    let active = true;
    void adminFetch('/admin/events', {
      credentials: 'same-origin',
      cache: 'no-store',
    })
      .then((response) => {
        if (!response.ok) throw new Error('Events unavailable');
        return response.json();
      })
      .then((rows: unknown) => {
        if (!active || !Array.isArray(rows)) return;
        const parsed = parseShellEvents(rows);
        setEvents(parsed);
        setEventsLoaded(true);
        const first = parsed[0]?.id ?? '';
        setSelectedEvent((current) => {
          const next = parsed.some((event) => event.id === current)
            ? current
            : first;
          activeEvent.current = next;
          return next;
        });
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [setEvents, setSelectedEvent, activeEvent, setEventsLoaded]);
  return (event: import('../event-setup/eventSetupApi.js').SetupEvent) =>
    setEvents((current) => [
      ...current.filter((item) => item.id !== event.id),
      ...parseShellEvents([event]),
    ]);
}

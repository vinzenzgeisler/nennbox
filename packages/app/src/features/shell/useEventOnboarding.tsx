import { useState } from 'react';
import { LiveOnboarding } from '../onboarding/LiveOnboarding.js';
import type { SetupEvent } from '../event-setup/eventSetupApi.js';
import type { ShellEvent } from './entryWorkspacePreferences.js';

export function useEventOnboarding({
  admin,
  eventsLoaded,
  events,
  selectedEvent,
  upsertEvent,
  changeEvent,
}: {
  admin: boolean;
  eventsLoaded: boolean;
  events: ShellEvent[];
  selectedEvent: string;
  upsertEvent: (event: SetupEvent) => void;
  changeEvent: (id: string) => void;
}) {
  const [active, setActive] = useState<{ templateId: string } | null>(null);
  const [created, setCreated] = useState(false);
  const eventCreated = (event: SetupEvent) => {
    upsertEvent(event);
    changeEvent(event.id);
    setCreated(true);
    setActive(null);
  };
  return {
    created,
    eventCreated,
    start: (templateId?: string) =>
      setActive({
        templateId: templateId || selectedEvent || events[0]?.id || '',
      }),
    wizard:
      admin && (active || (eventsLoaded && events.length === 0)) ? (
        <LiveOnboarding
          templateId={active?.templateId ?? ''}
          onCreated={eventCreated}
          {...(events.length ? { onCancel: () => setActive(null) } : {})}
        />
      ) : null,
  };
}

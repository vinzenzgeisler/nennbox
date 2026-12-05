import { useState } from 'react';
import { AppButton, SelectField } from '@nennbox/ui';

export type EventOption = {
  id: string;
  name: string;
  slug?: string;
  status?: 'draft' | 'open' | 'closed' | 'completed' | 'archived';
  registrationClosesAt?: string | null;
};
export function ShellEventPicker({
  events,
  activeEvent,
  canAdmin,
  onNewEvent,
  onEventChange,
}: {
  events: EventOption[];
  activeEvent: string;
  canAdmin: boolean;
  onNewEvent?: (() => void) | undefined;
  onEventChange?: ((id: string) => void) | undefined;
}) {
  const [showArchived, setShowArchived] = useState(false);
  return (
    <>
      <SelectField
        label="Veranstaltung"
        labelHidden
        id="nb-header-event"
        value={activeEvent}
        onChange={(event) =>
          event.target.value === '__new'
            ? onNewEvent?.()
            : onEventChange?.(event.target.value)
        }
      >
        <option value="">Veranstaltung wählen</option>
        {canAdmin && onNewEvent && (
          <option value="__new">Neue Veranstaltung</option>
        )}
        {events
          .filter(
            (event) =>
              showArchived ||
              event.status !== 'archived' ||
              event.id === activeEvent,
          )
          .map((event) => (
            <option key={event.id} value={event.id}>
              {event.name}
              {event.status === 'archived' ? ' (Archiviert)' : ''}
            </option>
          ))}
      </SelectField>
      {events.some((event) => event.status === 'archived') && (
        <AppButton
          tone="secondary"
          aria-pressed={showArchived}
          onClick={() => setShowArchived((value) => !value)}
        >
          {showArchived ? 'Archiv ausblenden' : 'Archiv anzeigen'}
        </AppButton>
      )}
    </>
  );
}

import { useEffect, useState } from 'react';
import {
  AppCheckbox,
  AppNotice,
  AppOptionCard,
  AppOptionCards,
} from '@nennbox/ui';
import { adminFetch } from '../../auth.js';
import {
  parseShellEvents,
  type ShellEvent,
} from '../shell/entryWorkspacePreferences.js';

export type InviteScope = {
  kind: 'organization' | 'events';
  eventIds: string[];
};
export const wholeClub: InviteScope = { kind: 'organization', eventIds: [] };

/** Offers “whole club” or a selection of not yet archived events (an invitation needs at least one). */
export function InviteScopeField({
  value,
  disabled,
  onChange,
}: {
  value: InviteScope;
  disabled: boolean;
  onChange: (next: InviteScope) => void;
}) {
  const [events, setEvents] = useState<ShellEvent[] | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let active = true;
    void adminFetch('/admin/events', {
      credentials: 'same-origin',
      cache: 'no-store',
    })
      .then((response) => {
        if (!response.ok) throw new Error('Events unavailable');
        return response.json() as Promise<unknown>;
      })
      .then((rows) => {
        if (active && Array.isArray(rows))
          setEvents(
            parseShellEvents(rows).filter((row) => row.status !== 'archived'),
          );
      })
      .catch(() => active && setFailed(true));
    return () => {
      active = false;
    };
  }, []);
  const toggle = (id: string, checked: boolean) =>
    onChange({
      kind: 'events',
      eventIds: checked
        ? [...value.eventIds, id]
        : value.eventIds.filter((current) => current !== id),
    });
  return (
    <>
      <AppOptionCards label="Zugriff">
        <AppOptionCard
          name="team-scope"
          value="organization"
          checked={value.kind === 'organization'}
          disabled={disabled}
          onChange={() => onChange(wholeClub)}
          label="Ganzer Verein"
          description="Zugriff auf alle Veranstaltungen und die Vereinseinstellungen."
        />
        <AppOptionCard
          name="team-scope"
          value="events"
          checked={value.kind === 'events'}
          disabled={disabled}
          onChange={() => onChange({ ...value, kind: 'events' })}
          label="Bestimmte Veranstaltungen"
          description="Nur die gewählten Veranstaltungen, ohne Vereinseinstellungen."
        />
      </AppOptionCards>
      {value.kind === 'events' &&
        (failed ? (
          <AppNotice tone="error">
            Die Veranstaltungen konnten nicht geladen werden.
          </AppNotice>
        ) : !events ? (
          <p role="status">Veranstaltungen werden geladen …</p>
        ) : !events.length ? (
          <AppNotice>Es gibt noch keine Veranstaltung zum Auswählen.</AppNotice>
        ) : (
          <AppOptionCards label="Veranstaltungen">
            {events.map((event) => (
              <AppCheckbox
                key={event.id}
                label={event.name}
                checked={value.eventIds.includes(event.id)}
                disabled={disabled}
                onChange={(change) => toggle(event.id, change.target.checked)}
              />
            ))}
          </AppOptionCards>
        ))}
      {value.kind === 'events' && events?.length && !value.eventIds.length ? (
        <small>Wähle mindestens eine Veranstaltung.</small>
      ) : null}
    </>
  );
}

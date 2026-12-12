import { useState } from 'react';
import { BottomSheet, MobileGlyph, SheetOptions } from '@nennbox/ui';
import { signOut } from '../../auth.js';
import type { EventOption } from './ShellEventPicker.js';

type Sheet = 'account' | 'events' | null;

/**
 * Phone account sheet behind the profile button and the event switch behind the
 * overview kicker: event, documents, settings and sign-out are reached here,
 * the floating bar keeps only the four daily destinations.
 */
export function MobileAccountSheet({
  sheet,
  setSheet,
  identity,
  initials,
  events,
  activeEvent,
  canAdmin,
  onNewEvent,
  onEventChange,
  onNavigate,
}: {
  sheet: Sheet;
  setSheet: (sheet: Sheet) => void;
  identity?:
    { name: string; role: string; organization?: string } | null | undefined;
  initials: string;
  events: EventOption[];
  activeEvent: string;
  canAdmin: boolean;
  onNewEvent?: (() => void) | undefined;
  onEventChange?: ((id: string) => void) | undefined;
  onNavigate: (id: string) => void;
}) {
  const [archived, setArchived] = useState(false);
  const close = () => setSheet(null);
  const eventName =
    events.find((event) => event.id === activeEvent)?.name ??
    'Veranstaltung wählen';
  const go = (id: string) => {
    close();
    onNavigate(id);
  };
  return (
    <>
      <BottomSheet
        open={sheet === 'account'}
        title="Konto"
        closeLabel="Schließen"
        onClose={close}
      >
        {identity && (
          <div className="nb-account-head">
            <b aria-hidden="true">{initials}</b>
            <span>
              <strong>{identity.name}</strong>
              <small>{identity.organization ?? identity.role}</small>
            </span>
          </div>
        )}
        <div className="nb-sheet-options" role="group" aria-label="Konto">
          <button
            type="button"
            className="nb-sheet-option"
            aria-haspopup="dialog"
            onClick={() => setSheet('events')}
          >
            <span className="nb-sheet-option-label">
              Veranstaltung wechseln
              <small>{eventName}</small>
            </span>
            <MobileGlyph name="chevron" />
          </button>
          <button
            type="button"
            className="nb-sheet-option"
            onClick={() => go('exports')}
          >
            <span className="nb-sheet-option-label">Dokumente</span>
            <MobileGlyph name="chevron" />
          </button>
          {canAdmin && (
            <button
              type="button"
              className="nb-sheet-option"
              onClick={() => go('account')}
            >
              <span className="nb-sheet-option-label">Einstellungen</span>
              <MobileGlyph name="chevron" />
            </button>
          )}
        </div>
        <div className="nb-account-danger">
          <button
            type="button"
            className="nb-sheet-option is-danger"
            onClick={() => void signOut()}
          >
            <span className="nb-sheet-option-label">Abmelden</span>
          </button>
        </div>
      </BottomSheet>
      <BottomSheet
        open={sheet === 'events'}
        title="Veranstaltung"
        closeLabel="Schließen"
        onClose={close}
      >
        <SheetOptions
          label="Veranstaltung"
          value={activeEvent}
          options={events
            .filter(
              (event) =>
                archived ||
                event.status !== 'archived' ||
                event.id === activeEvent,
            )
            .map((event) => ({
              key: event.id,
              label: `${event.name}${event.status === 'archived' ? ' (Archiviert)' : ''}`,
            }))}
          onChoose={(id) => {
            close();
            onEventChange?.(id);
          }}
        />
        {(events.some((event) => event.status === 'archived') ||
          (canAdmin && onNewEvent)) && (
          <div className="nb-account-extra">
            {events.some((event) => event.status === 'archived') && (
              <button
                type="button"
                className="nb-sheet-option"
                aria-pressed={archived}
                onClick={() => setArchived((value) => !value)}
              >
                <span className="nb-sheet-option-label">
                  {archived ? 'Archiv ausblenden' : 'Archiv anzeigen'}
                </span>
              </button>
            )}
            {canAdmin && onNewEvent && (
              <button
                type="button"
                className="nb-sheet-option"
                onClick={() => {
                  close();
                  onNewEvent();
                }}
              >
                <span className="nb-sheet-option-label">
                  Neue Veranstaltung
                </span>
              </button>
            )}
          </div>
        )}
      </BottomSheet>
    </>
  );
}

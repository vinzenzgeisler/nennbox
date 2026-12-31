import { useState } from 'react';
import { useSupportAvailable } from './useSupportAvailable.js';
import { BottomSheet, SheetAction, SheetOptions } from '@nennbox/ui';
import { getEmailCodeAuth, signOut } from '../../auth.js';
import { detectAuthLocale } from '../signin/signin-copy.js';
import { SecuritySettings } from '../security/SecuritySettings.js';
import type { EventOption } from './ShellEventPicker.js';
import { HelpLinks } from './HelpLinks.js';
import { useEventScoped } from './SessionPermissions.js';

type Sheet = 'account' | 'events' | 'security' | null;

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
  const support = useSupportAvailable();
  const eventScoped = useEventScoped();
  const english = detectAuthLocale() === 'en';
  const securityLabel = english ? 'Security' : 'Sicherheit';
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
          {getEmailCodeAuth() !== null && (
            <>
              <SheetAction
                label={
                  english
                    ? 'Account · Name & language'
                    : 'Konto · Name & Sprache'
                }
                chevron
                onClick={() => go('profile:account')}
              />
              <SheetAction
                label={english ? 'Passkeys & password' : 'Passkeys & Passwort'}
                chevron
                onClick={() => go('profile:security')}
              />
              <SheetAction
                label={english ? 'Signed-in devices' : 'Angemeldete Geräte'}
                chevron
                onClick={() => go('profile:devices')}
              />
            </>
          )}
          <SheetAction
            label="Veranstaltung wechseln"
            detail={eventName}
            chevron
            haspopup
            onClick={() => setSheet('events')}
          />
          <SheetAction
            label="Dokumente"
            chevron
            onClick={() => go('exports')}
          />
          {canAdmin && !eventScoped && (
            <SheetAction
              label={english ? 'Team' : 'Team verwalten'}
              chevron
              onClick={() => go('account:team')}
            />
          )}
          {canAdmin && (
            <SheetAction
              label="Einstellungen"
              chevron
              onClick={() => go('account')}
            />
          )}
        </div>
        <h3 className="nb-account-help-title">
          {support
            ? english
              ? 'Help & support'
              : 'Hilfe & Support'
            : english
              ? 'Help'
              : 'Hilfe'}
        </h3>
        <div
          className="nb-sheet-options"
          role="group"
          aria-label={english ? 'Help' : 'Hilfe'}
        >
          <HelpLinks english={english} mobile onFollow={close} />
          {support && (
            <SheetAction
              label={
                english
                  ? 'Contact NENNBOX support'
                  : 'NENNBOX-Support kontaktieren'
              }
              chevron
              onClick={() => go('profile:support')}
            />
          )}
        </div>
        <div className="nb-account-danger">
          <SheetAction label="Abmelden" danger onClick={() => void signOut()} />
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
              <SheetAction
                label={archived ? 'Archiv ausblenden' : 'Archiv anzeigen'}
                pressed={archived}
                onClick={() => setArchived((value) => !value)}
              />
            )}
            {canAdmin && onNewEvent && (
              <SheetAction
                label="Neue Veranstaltung"
                onClick={() => {
                  close();
                  onNewEvent();
                }}
              />
            )}
          </div>
        )}
      </BottomSheet>
      <BottomSheet
        open={sheet === 'security'}
        title={securityLabel}
        closeLabel={english ? 'Close' : 'Schließen'}
        onClose={close}
      >
        {sheet === 'security' && (
          <SecuritySettings locale={detectAuthLocale()} />
        )}
      </BottomSheet>
    </>
  );
}

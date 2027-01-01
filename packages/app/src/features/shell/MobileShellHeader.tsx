import { useContext, useState } from 'react';
import {
  AccountButton,
  MobilePageHeader,
  MobileSegment,
  PageKicker,
} from '@nennbox/ui';
import { MobileShellContext } from './MobileShellContext.js';
import { MobileAccountSheet } from './MobileAccountSheet.js';
import type { EventOption } from './ShellEventPicker.js';
import { MAIN_VIEWS } from './mobileTabs.js';
import { VIEW_TITLES, type View } from './navigationRegistry.js';

/**
 * Header of the phone shell: large title, account button on the four main
 * pages, back button on the pages reached from the account sheet. The event is
 * shown only as a kicker on the overview and in the account sheet. A detail
 * page brings its own header.
 */
export function MobileShellHeader({
  view,
  settingsView,
  hidden,
  identity,
  events,
  activeEvent,
  canAdmin,
  canMessages,
  canTickets,
  unreadTickets,
  onNewEvent,
  onEventChange,
  onNavigate,
  slotRef,
}: {
  view: View;
  settingsView: boolean;
  hidden: boolean;
  identity?:
    { name: string; role: string; organization?: string } | null | undefined;
  events: EventOption[];
  activeEvent: string;
  canAdmin: boolean;
  canMessages: boolean;
  canTickets: boolean;
  unreadTickets: number | null;
  onNewEvent?: (() => void) | undefined;
  onEventChange?: ((id: string) => void) | undefined;
  onNavigate: (id: string) => void;
  slotRef: (element: HTMLElement | null) => void;
}) {
  const { page } = useContext(MobileShellContext);
  const [sheet, setSheet] = useState<'account' | 'events' | 'security' | null>(
    null,
  );
  // Settings and documents own their header so subpages have a local way back.
  if (hidden || settingsView || view === 'exports') return null;
  const main = !page && MAIN_VIEWS.includes(view);
  const initials = (identity?.name ?? '')
    .split(/\s+/)
    .map((part) => part[0])
    .slice(0, 2)
    .join('')
    .toUpperCase();
  const eventName = events.find((event) => event.id === activeEvent)?.name;
  return (
    <>
      <MobilePageHeader
        titleId="admin-page-title"
        title={
          page?.title ??
          (view === 'overview' ? 'Heute zu tun' : VIEW_TITLES[view])
        }
        {...(main
          ? {}
          : {
              onBack: page?.onBack ?? (() => onNavigate('overview')),
              backLabel:
                page && view === 'payments'
                  ? 'Zurück zum Zahlungsüberblick'
                  : 'Zurück zur Übersicht',
            })}
        kicker={
          view === 'overview' && !page ? (
            <PageKicker
              label={eventName ?? 'Veranstaltung wählen'}
              actionLabel="Veranstaltung wechseln"
              onClick={() => setSheet('events')}
            />
          ) : main ? (
            // Same height as the kicker: the title keeps its place when the tab changes.
            <span className="nb-mheader-kicker-spacer" aria-hidden="true" />
          ) : undefined
        }
        trailing={
          <>
            <span className="nb-mheader-slot" ref={slotRef} />
            {main && (
              <AccountButton
                initials={initials || '·'}
                label="Konto"
                onClick={() => setSheet('account')}
              />
            )}
          </>
        }
        below={
          (view === 'messages' || view === 'tickets') &&
          canMessages &&
          canTickets ? (
            <MobileSegment
              label="Nachrichten und Tickets"
              current={view}
              onChange={onNavigate}
              items={[
                { id: 'messages', label: 'Nachrichten' },
                {
                  id: 'tickets',
                  label: 'Tickets',
                  count: unreadTickets ?? undefined,
                },
              ]}
            />
          ) : undefined
        }
      />
      <MobileAccountSheet
        sheet={sheet}
        setSheet={setSheet}
        identity={identity}
        initials={initials || '·'}
        events={events}
        activeEvent={activeEvent}
        canAdmin={canAdmin}
        onNewEvent={onNewEvent}
        onEventChange={onEventChange}
        onNavigate={onNavigate}
      />
    </>
  );
}

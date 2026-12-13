import { initialShellView, clearLegalHash } from './shellLocation.js';
import { useUnreadTickets } from '../tickets/useUnreadTickets.js';
import './shell.css';
import { ShellEventPicker, type EventOption } from './ShellEventPicker.js';
import { EntrySelectionProvider } from '../entries/EntrySelectionState.js';
import { usePreviewEscape } from './usePreviewEscape.js';
import type { EntryResponse as Entry } from '@nennbox/contracts';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  AdminNavigation,
  AppButton,
  AdminWorkspace,
  PageHeader,
  useCompactTouch,
} from '@nennbox/ui';
import { getEmailCodeAuth } from '../../auth.js';
import { detectAuthLocale } from '../signin/signin-copy.js';
import { SecurityDialog } from '../security/SecurityDialog.js';
import { ShellPalette } from './ShellPalette.js';
import { ShellBrand, ShellUser, nennungsschluss } from './ShellParts.js';
import {
  MobileShellContext,
  useMobileShellState,
} from './MobileShellContext.js';
import { MobileShellHeader } from './MobileShellHeader.js';
import { currentMobileTab, mobileTabs } from './mobileTabs.js';
import {
  APP_NAVIGATION_REGISTRY,
  APP_SETTINGS_TARGETS,
  VIEW_TITLES,
  type View,
} from './navigationRegistry.js';
import { useCommandShortcut } from './useCommandShortcut.js';
export { APP_NAVIGATION_REGISTRY } from './navigationRegistry.js';
export type ShellModule = {
  id: string;
  displayName: string;
  source: 'core' | 'official' | 'private';
  enabled: boolean;
  navigationLabel?: string;
};
export function AppShell({
  children,
  initialView = 'entries',
  onNewEvent,
  permissions = [],
  canManageModules = false,
  previewOpen = true,
  detailOpen = false,
  identity,
  onClosePreview,
  activeEvent = '',
  events = [],
  entryCount = 0,
  onEventChange,
  messageEntryId,
  onClearMessageSelection,
  entriesNavigationRevision,
  onEntrySearch,
  onEntrySelect,
}: {
  initialView?: View;
  onNewEvent?: () => void;
  children:
    ReactNode | ((view: View, navigate: (id: string) => void) => ReactNode);
  canManageModules?: boolean;
  permissions?: readonly string[];
  previewOpen?: boolean;
  detailOpen?: boolean;
  /** `organization` replaces the role under the name once it is known. */
  identity?: { name: string; role: string; organization?: string } | null;
  onClosePreview?: () => void;
  activeEvent?: string;
  events?: EventOption[];
  entryCount?: number;
  onEventChange?: (id: string) => void;
  messageEntryId?: string | null;
  onClearMessageSelection?: () => void;
  entriesNavigationRevision?: number;
  /** Opens the entries filtered by a text typed into „Suchen und springen“. */
  onEntrySearch?: (search: string) => void;
  onEntrySelect?: (entry: Entry) => void;
}) {
  const [commandOpen, setCommandOpen] = useState(false);
  const compact = useCompactTouch();
  const listSearch = useRef<(() => void) | null>(null);
  const navigateTo = useRef<(id: string) => void>(() => undefined);
  const [mobileShell, setHeaderSlot] = useMobileShellState(
    navigateTo,
    listSearch,
  );
  useCommandShortcut(() => setCommandOpen((open) => !open));
  const [selection, setSelection] = useState<{ view: View; revision: number }>({
    view: initialShellView(initialView),
    revision: 0,
  });
  useEffect(() => {
    const openLegal = () => {
      if (window.location.hash.startsWith('#legal-texts'))
        setSelection({
          view: 'account',
          revision: entriesNavigationRevision ?? 0,
        });
    };
    window.addEventListener('hashchange', openLegal);
    return () => window.removeEventListener('hashchange', openLegal);
  }, [entriesNavigationRevision]);
  const view =
    (entriesNavigationRevision ?? 0) > selection.revision
      ? 'entries'
      : selection.view;
  const requestedView =
    messageEntryId && view === 'entries' ? 'messages' : view;
  const canWrite = permissions.includes('entry:write');
  const unreadTickets = useUnreadTickets(
    activeEvent,
    permissions.includes('ticket:read'),
  );
  const canAdmin = permissions.includes('role:admin');
  const allowed = (id: View) =>
    id === 'tickets'
      ? permissions.includes('ticket:read')
      : ['account', 'setup', 'workflow'].includes(id)
        ? canAdmin
        : id === 'payments'
          ? canWrite || permissions.includes('payment:write')
          : id === 'messages'
            ? canWrite
            : id === 'modules'
              ? canManageModules
              : true;
  const currentView = allowed(requestedView) ? requestedView : 'entries';
  const navigationGroups = APP_NAVIGATION_REGISTRY.map((group) => ({
    ...group,
    items: group.items.filter((item) => allowed(item.id)),
  })).filter((group) => group.items.length);
  const settingsView = ['account', 'setup', 'workflow', 'modules'].includes(
    currentView,
  );
  const selectedEvent = events.find((event) => event.id === activeEvent);
  usePreviewEscape(onClosePreview, previewOpen);
  const [now] = useState(() => Date.now());
  const deadlineDays = selectedEvent?.registrationClosesAt
    ? Math.ceil(
        (new Date(selectedEvent.registrationClosesAt).getTime() - now) /
          86400000,
      )
    : null;
  const eventBreadcrumb = (
    <span className="nb-app-breadcrumb nb-shell-event-breadcrumb">
      <ShellEventPicker
        events={events}
        activeEvent={activeEvent}
        canAdmin={canAdmin}
        onNewEvent={onNewEvent}
        onEventChange={onEventChange}
      />
      <span aria-hidden="true">/</span>
      <span>{settingsView ? 'Einstellungen' : VIEW_TITLES[currentView]}</span>
    </span>
  );
  const navigationItems = navigationGroups
    .flatMap((group) => group.items)
    .concat(APP_SETTINGS_TARGETS.filter((item) => allowed(item.id)))
    .concat(
      canManageModules
        ? [{ id: 'modules', label: 'Module', icon: 'settings' }]
        : [],
    );
  const navigate = (id: string) => {
    clearLegalHash();
    if (id === 'tickets') {
      const query = new URLSearchParams(location.search);
      if (activeEvent) query.set('eventId', activeEvent);
      history.pushState(null, '', '/app/tickets?' + query.toString());
    } else if (/\/tickets\/?$/.test(location.pathname)) {
      history.pushState(null, '', '/app' + location.search);
    }
    onClearMessageSelection?.();
    const item = navigationItems.find((entry) => entry.id === id);
    if (item)
      setSelection({
        view: item.id,
        revision: entriesNavigationRevision ?? 0,
      });
  };
  const palette = (
    <ShellPalette
      open={commandOpen}
      onClose={() => setCommandOpen(false)}
      view={currentView}
      navigationItems={navigationItems}
      events={events}
      activeEvent={activeEvent}
      navigate={navigate}
      onEventChange={onEventChange}
      onEntrySelect={onEntrySelect}
      onEntrySearch={onEntrySearch}
      onClearMessageSelection={onClearMessageSelection}
    />
  );
  useEffect(() => {
    navigateTo.current = navigate;
  });
  const phoneTabs = mobileTabs(allowed);
  const [securityOpen, setSecurityOpen] = useState(false);
  const builtInAuth = getEmailCodeAuth() !== null;
  return (
    <MobileShellContext.Provider value={mobileShell}>
      <EntrySelectionProvider>
        {builtInAuth && (
          <SecurityDialog
            open={securityOpen}
            locale={detectAuthLocale()}
            onClose={() => setSecurityOpen(false)}
          />
        )}
        <AdminWorkspace
          navigation={
            <AdminNavigation
              brand={<ShellBrand />}
              ariaLabel="Hauptnavigation"
              eventInHeader
              onSearch={() =>
                listSearch.current ? listSearch.current() : setCommandOpen(true)
              }
              mobileTabs={phoneTabs}
              mobileCurrent={
                settingsView || ['exports'].includes(currentView)
                  ? null
                  : currentMobileTab(phoneTabs, currentView)
              }
              eventLabel="Veranstaltung"
              eventPlaceholder="Veranstaltung wählen"
              events={events.map((event) => ({
                id: event.id,
                label: event.name,
              }))}
              selectedEvent={activeEvent}
              onEventChange={(id) => onEventChange?.(id)}
              groups={navigationGroups.map((group) => ({
                label: group.label,
                items: group.items.map((item) => ({
                  ...item,
                  ...(item.id === 'entries' ? { count: entryCount } : {}),
                  ...(item.id === 'tickets' && unreadTickets !== null
                    ? { count: unreadTickets }
                    : {}),
                })),
              }))}
              current={settingsView ? 'account' : currentView}
              onNavigate={navigate}
              user={
                <ShellUser
                  identity={identity}
                  onOpenSecurity={
                    builtInAuth ? () => setSecurityOpen(true) : undefined
                  }
                />
              }
            />
          }
          header={
            compact ? (
              <MobileShellHeader
                view={currentView}
                settingsView={settingsView}
                hidden={detailOpen && currentView === 'entries'}
                identity={identity}
                events={events}
                activeEvent={activeEvent}
                canAdmin={canAdmin}
                canMessages={allowed('messages')}
                canTickets={allowed('tickets')}
                unreadTickets={unreadTickets}
                onNewEvent={onNewEvent}
                onEventChange={onEventChange}
                onNavigate={navigate}
                slotRef={setHeaderSlot}
              />
            ) : detailOpen && currentView === 'entries' ? (
              <div className="nb-app-detail-breadcrumb">{eventBreadcrumb}</div>
            ) : (
              <PageHeader
                title={
                  settingsView ? 'Einstellungen' : VIEW_TITLES[currentView]
                }
                actions={
                  currentView === 'entries' && canWrite ? (
                    <AppButton
                      tone="primary"
                      onClick={() => navigate('messages')}
                    >
                      Nachricht schreiben
                    </AppButton>
                  ) : undefined
                }
                eyebrow={eventBreadcrumb}
                description={nennungsschluss(currentView, deadlineDays)}
              />
            )
          }
          inset={currentView !== 'entries'}
          overlay={palette}
        >
          {typeof children === 'function'
            ? children(currentView, navigate)
            : children}
        </AdminWorkspace>
      </EntrySelectionProvider>
    </MobileShellContext.Provider>
  );
}

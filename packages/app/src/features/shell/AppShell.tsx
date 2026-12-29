import { ShellContent } from './ShellContent.js';
import type { AppShellProps } from './app-shell-props.js';
import { initialShellView, clearLegalHash } from './shellLocation.js';
import { useUnreadTickets } from '../tickets/useUnreadTickets.js';
import './shell.css';
import { ShellEventPicker } from './ShellEventPicker.js';
import { EntrySelectionProvider } from '../entries/EntrySelectionState.js';
import { usePreviewEscape } from './usePreviewEscape.js';
import { useEffect, useRef, useState } from 'react';
import {
  AdminNavigation,
  AppButton,
  AdminWorkspace,
  PageHeader,
  useCompactTouch,
} from '@nennbox/ui';
import { ProfileMenu } from './ProfileMenu.js';
import { ProfileDialogs, type ProfileDialog } from './ProfileDialogs.js';
import { writeSettingsLocation } from '../team/settingsIndex.js';
import { ShellPalette } from './ShellPalette.js';
import { ShellBrand, nennungsschluss } from './ShellParts.js';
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
import { canOpenShellView } from './navigationPermissions.js';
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
}: AppShellProps) {
  const [commandOpen, setCommandOpen] = useState(false);
  const [profileDialog, setProfileDialog] = useState<ProfileDialog>(null);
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
      if (
        window.location.hash.startsWith('#legal-texts') ||
        window.location.hash.startsWith('#settings/')
      )
        setSelection({
          view: initialShellView('account'),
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
    canOpenShellView(id, permissions, canManageModules);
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
    if (id.startsWith('profile:')) {
      setProfileDialog(id.slice(8) as ProfileDialog);
      return;
    }
    const [target, section, field] = id.split(':');
    id = target!;
    if (section) {
      writeSettingsLocation(section, decodeURIComponent(field ?? ''));
      if (['setup', 'workflow', 'modules'].includes(section)) id = section;
    } else clearLegalHash();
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
  return (
    <MobileShellContext.Provider value={mobileShell}>
      <EntrySelectionProvider>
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
              current={settingsView ? '' : currentView}
              onNavigate={navigate}
              user={
                <ProfileMenu
                  {...{ identity, eventName: selectedEvent?.name }}
                  canAdmin={canAdmin}
                  onNavigate={navigate}
                  onEvents={() => setProfileDialog('events')}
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
                titleId="admin-page-title"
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
          overlay={
            <>
              {palette}
              <ProfileDialogs
                mode={profileDialog}
                onClose={() => setProfileDialog(null)}
                events={events}
                activeEvent={activeEvent}
                canAdmin={canAdmin}
                onNewEvent={onNewEvent}
                onEventChange={onEventChange}
              />
            </>
          }
        >
          <ShellContent {...{ view: currentView, navigate, children }} />
        </AdminWorkspace>
      </EntrySelectionProvider>
    </MobileShellContext.Provider>
  );
}

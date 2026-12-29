import { useAdminRouting } from './useAdminRouting.js';
import { AdminRouteStatus } from './AdminRouteStatus.js';
import { navigateEvent, navigateEntriesRoot } from './adminNavigation.js';
import { useEventOnboarding } from './useEventOnboarding.js';
import { SessionPermissions, eventPermissions } from './SessionPermissions.js';
import {
  usePreviewPreference,
  readEntryEvent,
  type ShellEvent,
} from './entryWorkspacePreferences.js';
import { usePreviewStatusChange } from './usePreviewStatusChange.js';
import { useWorkspacePreview } from '@nennbox/ui';
import { SettingsViews } from './SettingsViews.js';
import { useCallback, useRef, useState } from 'react';
import type { EntryResponse as Entry } from '@nennbox/contracts';
import { fetchAdminEntry } from './fetchAdminEntry.js';
import type { WorkflowView } from '../entries/AdminEntriesModel.js';
import { AdminEntries } from '../entries/AdminEntries.js';
import { AppShell } from './AppShell.js';
import { AdminPayments } from '../payments/AdminPayments.js';
import { AdminOverview } from '../overview/AdminOverview.js';
import { AdminExports } from '../exports/AdminExports.js';
import { emptyEntriesTarget } from '../overview/overviewModel.js';
import { AdminCommunication } from '../tickets/AdminCommunication.js';
import type { MessageSeed } from '../messages/messageSeed.js';
import { ShellEntryPreview } from './ShellEntryPreview.js';
import { useLoadShellEvents } from './useLoadShellEvents.js';
import { useAdminIdentity } from './useAdminIdentity.js';
export function AdminApplication() {
  const previewViewport = useWorkspacePreview();
  const identity = useAdminIdentity();
  const [eventsLoaded, setEventsLoaded] = useState(false);
  const [events, setEvents] = useState<ShellEvent[]>([]);
  const [entryCount, setEntryCount] = useState(0);
  const [entriesTarget, setEntriesTarget] = useState(emptyEntriesTarget);
  const [selectedEvent, setSelectedEvent] = useState(readEntryEvent);
  const [selectedEntry, setSelectedEntry] = useState<Entry | null>(null);
  const [messageSeed, setMessageSeed] = useState<MessageSeed | null>(null);
  const [workflow, setWorkflow] = useState<WorkflowView | null>(null);
  const [previewBusy, setPreviewBusy] = useState(false);
  const [previewOpen, setPreviewOpen] = usePreviewPreference();
  const [detailOpen, setDetailOpen] = useState(false);
  const closePreview = () => setPreviewOpen(false);
  const activeEvent = useRef('');
  const changeEvent = useCallback(
    (id: string, restore = false) => {
      if (!restore) navigateEvent(id, events);
      activeEvent.current = id;
      setSelectedEvent(id);
      setEntriesTarget((current) => ({ ...current, filters: {} }));
      setSelectedEntry(null);
      setMessageSeed(null);
      setDetailOpen(false);
      setPreviewBusy(false);
    },
    [events],
  );
  const routing = useAdminRouting({
    events,
    loaded: eventsLoaded,
    selectedEvent,
    changeEvent,
    selectedEntry,
    setSelectedEntry,
    setDetailOpen,
    setPreviewOpen,
  });
  const selectPaletteEntry = useCallback(
    (entry: Entry) => {
      if (entry.eventId !== activeEvent.current) return;
      setSelectedEntry(entry);
      setDetailOpen(!previewViewport);
      setPreviewOpen(previewViewport);
      if (!previewViewport) routing.open(entry);
      setEntriesTarget((current) => ({
        revision: current.revision + 1,
        filters: {
          search: entry.adminDetails?.driver.name ?? entry.orgaCode ?? '',
        },
      }));
    },
    [previewViewport, setPreviewOpen, routing],
  );
  const handleSelectionChange = useCallback(
    (entry: Entry | null) => {
      setSelectedEntry(entry);
      if (detailOpen && entry) routing.open(entry);
      if (entry) setPreviewOpen(true);
      else {
        setDetailOpen(false);
        setPreviewOpen(false);
      }
    },
    [setPreviewOpen, detailOpen, routing],
  );
  const upsertEvent = useLoadShellEvents(
    setEvents,
    setSelectedEvent,
    activeEvent,
    setEventsLoaded,
  );
  const [entriesRevision, setEntriesRevision] = useState(0);
  const [previewAdvance, setPreviewAdvance] = useState<{
    eventId: string;
    entryId: string;
  } | null>(null);
  const previewAccepted = useCallback(
    ({ eventId, entryId }: { eventId: string; entryId: string }) => {
      setPreviewAdvance({ eventId, entryId });
    },
    [],
  );
  const entriesChanged = useCallback(
    () => setEntriesRevision((value) => value + 1),
    [],
  );
  const openMessages = useCallback(
    (seed: MessageSeed) => {
      setMessageSeed(seed);
      setDetailOpen(false);
      setPreviewOpen(false);
    },
    [setPreviewOpen],
  );
  const previewStatus = usePreviewStatusChange({
    selectedEntry,
    activeEvent,
    setPreviewBusy,
    setSelectedEntry,
    previewAccepted,
    entriesChanged,
  });
  const entryPreview = (
    <ShellEntryPreview
      entry={selectedEntry}
      workflow={workflow}
      busy={previewBusy}
      onClose={closePreview}
      onMessage={openMessages}
      onOpenDetail={() => routing.open(selectedEntry)}
      status={previewStatus}
    />
  );
  const onboarding = useEventOnboarding({
    admin: identity?.permissions?.includes('role:admin') ?? false,
    eventsLoaded,
    events,
    selectedEvent,
    upsertEvent,
    changeEvent,
  });
  const archived =
    events.find((event) => event.id === selectedEvent)?.status === 'archived';
  if (routing.error || routing.resolving)
    return <AdminRouteStatus code={routing.error} />;
  if (onboarding.wizard && !events.length) return onboarding.wizard;
  return (
    <SessionPermissions.Provider
      value={eventPermissions(identity?.permissions, archived)}
    >
      <AppShell
        initialView={onboarding.created ? 'setup' : 'entries'}
        onNewEvent={onboarding.start}
        permissions={identity?.permissions ?? []}
        canManageModules={identity?.canManageModules ?? false}
        events={events}
        messageEntryId={
          messageSeed?.entryId ?? messageSeed?.entryIds?.[0] ?? null
        }
        onClearMessageSelection={() => setMessageSeed(null)}
        activeEvent={selectedEvent}
        entryCount={entryCount}
        entriesNavigationRevision={entriesTarget.revision}
        onEventChange={changeEvent}
        onEntrySelect={selectPaletteEntry}
        onEntrySearch={(search) => {
          setSelectedEntry(null);
          setDetailOpen(false);
          setEntriesTarget((current) => ({
            revision: current.revision + 1,
            filters: { search },
          }));
        }}
        previewOpen={previewOpen && !detailOpen}
        detailOpen={detailOpen}
        identity={identity}
        onClosePreview={closePreview}
      >
        {(view, navigate) =>
          onboarding.wizard ? (
            onboarding.wizard
          ) : view === 'overview' ? (
            <AdminOverview
              name={identity?.name}
              onOpenPayments={() => navigate('payments')}
              onOpenTickets={() => navigate('tickets')}
              eventId={selectedEvent}
              onOpenSettings={
                identity?.permissions?.includes('role:admin')
                  ? () => navigate('account')
                  : undefined
              }
              onTotalChange={setEntryCount}
              onOpenEntry={async (id) => {
                const requestedEvent = activeEvent.current;
                const entry = await fetchAdminEntry(id);
                if (
                  activeEvent.current !== requestedEvent ||
                  entry.eventId !== requestedEvent
                )
                  return;
                selectPaletteEntry(entry);
                routing.open(entry);
                setDetailOpen(true);
              }}
              onOpenEntries={(filters) => {
                setSelectedEntry(null);
                setDetailOpen(false);
                setEntriesTarget((current) => ({
                  revision: current.revision + 1,
                  filters,
                }));
              }}
            />
          ) : view === 'exports' ? (
            <AdminExports eventId={selectedEvent} />
          ) : view === 'payments' ? (
            <AdminPayments eventId={selectedEvent} />
          ) : view === 'entries' ? (
            <AdminEntries
              key={view}
              filterRevision={entriesTarget.revision}
              initialFilters={entriesTarget.filters}
              onFiltersConsumed={() =>
                setEntriesTarget((current) => ({ ...current, filters: {} }))
              }
              preview={
                previewViewport && previewOpen && !detailOpen
                  ? entryPreview
                  : undefined
              }
              mobilePreviewOpen={false}
              eventId={selectedEvent}
              onEventChange={changeEvent}
              onTotalChange={setEntryCount}
              detailOpen={detailOpen}
              autoPreview={previewViewport}
              autoSelectFirst={previewViewport && previewOpen}
              onOpenDetail={() => {
                routing.open(selectedEntry);
              }}
              onCloseDetail={() => {
                navigateEntriesRoot();
                setDetailOpen(false);
                setPreviewOpen(previewViewport);
              }}
              onClosePreview={closePreview}
              onMessage={openMessages}
              onSelectionChange={handleSelectionChange}
              onWorkflowChange={setWorkflow}
              entriesRevision={entriesRevision}
              previewAdvance={previewAdvance}
              onPreviewAdvanceHandled={() => setPreviewAdvance(null)}
              selectedEntry={selectedEntry}
            />
          ) : view === 'messages' || view === 'tickets' ? (
            <AdminCommunication
              view={view}
              eventId={selectedEvent}
              seed={messageSeed ?? undefined}
            />
          ) : (
            <SettingsViews
              view={view}
              archived={archived}
              publicEvent={events.find((event) => event.id === selectedEvent)}
              navigate={navigate}
              eventId={selectedEvent}
              canManageModules={identity?.canManageModules ?? false}
              onDeleted={(id) => {
                setEvents((current) =>
                  current.filter((event) => event.id !== id),
                );
                changeEvent(events.find((event) => event.id !== id)?.id ?? '');
              }}
              onNewEvent={onboarding.start}
              onCreated={onboarding.eventCreated}
              onEventChange={changeEvent}
              onDocumentsSaved={() => {
                setSelectedEntry(null);
                entriesChanged();
              }}
            />
          )
        }
      </AppShell>
    </SessionPermissions.Provider>
  );
}

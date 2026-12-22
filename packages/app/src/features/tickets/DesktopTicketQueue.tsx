import { TicketQueueFilters } from './TicketQueueFilters.js';
import { useEffect, useState } from 'react';
import {
  AppButton,
  Menu,
  MenuItem,
  TabList,
  TabPanel,
  WorkspaceSplit,
  useWorkspacePreview,
} from '@nennbox/ui';
import { adminFetch } from '../../auth.js';
import {
  loadTicket,
  loadTickets,
  ticketChanged,
  type Ticket,
  type TicketFilters,
} from './ticketsApi.js';
import { ParkedTicketMail } from './TicketMailbox.js';
import { DesktopTicketDetail } from './DesktopTicketDetail.js';
import { TicketCreate } from './TicketCreate.js';
import { ticketTranslations } from './ticketTranslations.js';
import { TicketQueueList } from './TicketQueueList.js';
import './desktop-tickets.css';
import './desktop-ticket-controls.css';

type Named = { id: string; name: string };
const initialRoute = () => {
  const query = new URLSearchParams(location.search);
  return {
    id: query.get('ticket'),
    detail: query.get('ticketView') === 'detail',
  };
};
export function DesktopTicketQueue({
  eventId,
  writable,
  groupId,
  entryId,
}: {
  eventId: string;
  writable: boolean;
  groupId?: string;
  entryId?: string;
}) {
  const previewAvailable = useWorkspacePreview();
  const [route, setRoute] = useState(initialRoute);
  const [tab, setTab] = useState('queue');
  const [creating, setCreating] = useState(false);
  const [filters, setFilters] = useState<TicketFilters>({
    eventId,
    ...(groupId ? { group: groupId } : {}),
    ...(entryId ? { entry: entryId } : {}),
  });
  const [items, setItems] = useState<Ticket[] | null>(null);
  const [selected, setSelected] = useState<Ticket | null>(null);
  const [members, setMembers] = useState<Named[]>([]);
  const [events, setEvents] = useState<Named[]>([]);
  const [metadataError, setMetadataError] = useState(false);
  const [listError, setListError] = useState(false);
  const [detailError, setDetailError] = useState(false);
  const [revision, setRevision] = useState(0);
  const navigate = (id: string | null, detail = false) => {
    const url = new URL(location.href);
    if (id) url.searchParams.set('ticket', id);
    else url.searchParams.delete('ticket');
    if (detail) url.searchParams.set('ticketView', 'detail');
    else url.searchParams.delete('ticketView');
    history.pushState(null, '', url);
    setRoute({ id, detail });
  };
  useEffect(() => {
    const onPop = () => setRoute(initialRoute());
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);
  useEffect(() => {
    const controller = new AbortController();
    const read = async (path: string) => {
      const response = await adminFetch(path, { signal: controller.signal });
      if (!response.ok) throw new Error();
      return response.json() as Promise<Named[]>;
    };
    void Promise.all([
      read('/admin/ticket-mailbox/assignees'),
      read('/admin/events'),
    ])
      .then(([team, list]) => {
        if (!controller.signal.aborted) {
          setMembers(team);
          setEvents(list);
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) setMetadataError(true);
      });
    return () => controller.abort();
  }, []);
  useEffect(() => {
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      setItems(null);
      setListError(false);
      void loadTickets(
        false,
        { ...filters, ...(tab === 'mine' ? { assignee: 'me' } : {}) },
        controller.signal,
      )
        .then((value) => {
          if (!controller.signal.aborted) setItems(value);
        })
        .catch(() => {
          if (!controller.signal.aborted) setListError(true);
        });
    }, 200);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [filters, tab, revision]);
  useEffect(() => {
    if (!route.id) return;
    const controller = new AbortController();
    void loadTicket(false, route.id, controller.signal)
      .then((value) => {
        if (!controller.signal.aborted) {
          setSelected(value);
          setDetailError(false);
          ticketChanged();
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setSelected(null);
          setDetailError(true);
        }
      });
    return () => controller.abort();
  }, [route.id, revision]);
  const refresh = async () => {
    setRevision((value) => value + 1);
    ticketChanged();
  };
  const updateFilter = (key: keyof TicketFilters, value: string) =>
    setFilters((current) => ({ ...current, [key]: value }));
  const close = () => {
    navigate(null);
    setSelected(null);
  };
  const detail = route.id && (
    <>
      <div className="nb-ticket-preview-actions">
        <AppButton
          tone="ghost"
          onClick={() => navigate(route.id, !route.detail)}
        >
          {route.detail ? 'Zur Vorschau' : 'Detailseite öffnen'}
        </AppButton>
        <AppButton tone="ghost" onClick={close}>
          Schließen
        </AppButton>
      </div>
      {detailError ? (
        <p role="alert">
          Ticket konnte nicht geladen werden.{' '}
          <AppButton tone="ghost" onClick={() => void refresh()}>
            Erneut versuchen
          </AppButton>
        </p>
      ) : selected?.id === route.id ? (
        <DesktopTicketDetail
          key={selected.id}
          ticket={selected}
          writable={writable}
          members={members}
          onSaved={refresh}
        />
      ) : (
        <p role="status">Wird geladen …</p>
      )}
    </>
  );
  if (route.id && (route.detail || !previewAvailable))
    return (
      <section className="nb-ticket-detail-page">
        <AppButton tone="ghost" onClick={close}>
          ‹ Zur Warteschlange
        </AppButton>
        {detail}
      </section>
    );
  if (creating)
    return (
      <section className="nb-ticket-detail-page">
        <AppButton tone="ghost" onClick={() => setCreating(false)}>
          Zur Warteschlange
        </AppButton>
        <TicketCreate
          portal={false}
          t={ticketTranslations.de}
          eventId={eventId}
          {...(groupId ? { groupId } : {})}
          {...(entryId ? { entryId } : {})}
          onCreated={async (id) => {
            setCreating(false);
            navigate(id);
            await refresh();
          }}
        />
      </section>
    );
  const queue = (
    <>
      <TicketQueueFilters
        filters={filters}
        mine={tab === 'mine'}
        members={members}
        events={events}
        onChange={updateFilter}
      />
      {metadataError && (
        <p role="alert">
          Team oder Veranstaltungen konnten nicht geladen werden.
        </p>
      )}
      {listError ? (
        <p role="alert">
          Tickets konnten nicht geladen werden.{' '}
          <AppButton tone="ghost" onClick={() => void refresh()}>
            Erneut versuchen
          </AppButton>
        </p>
      ) : items === null ? (
        <p role="status">Wird geladen …</p>
      ) : !items.length ? (
        <p>Keine Tickets für diese Auswahl.</p>
      ) : (
        <>
          <TicketQueueList
            items={items}
            selectedId={route.id}
            members={members}
            onOpen={(id) => {
              setSelected(null);
              navigate(id);
            }}
          />
        </>
      )}
    </>
  );
  return (
    <section
      className="nb-desktop-ticket-queue"
      aria-label="Ticket-Warteschlange"
    >
      <div className="nb-ticket-queue-heading">
        <p>
          {items
            ? `${items.length} Tickets · ${items.filter((ticket) => ticket.status === 'open').length} offen in dieser Auswahl`
            : 'Ticket-Warteschlange'}
        </p>
        <Menu label="Aktionen für die Ticketliste">
          {writable && (
            <MenuItem onClick={() => setCreating(true)}>Neue Frage</MenuItem>
          )}
          <MenuItem onClick={() => void refresh()}>Aktualisieren</MenuItem>
        </Menu>
      </div>
      <WorkspaceSplit
        previewLabel="Ticket-Vorschau"
        preview={detail}
        filters={
          <TabList
            label="Ticketbereiche"
            tabs={[
              { id: 'queue', label: 'Warteschlange' },
              { id: 'mine', label: 'Meine Tickets' },
              { id: 'mail', label: 'Unzugeordnete E-Mails' },
            ]}
            selected={tab}
            onChange={(value) => {
              setTab(value);
              close();
            }}
          />
        }
      >
        <TabPanel id={tab}>
          {tab === 'mail' ? (
            <ParkedTicketMail eventId={eventId} writable={writable} inline />
          ) : (
            queue
          )}
        </TabPanel>
      </WorkspaceSplit>
    </section>
  );
}

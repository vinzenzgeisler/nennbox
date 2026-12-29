import { useContext, useEffect, useState } from 'react';
import {
  Menu,
  Skeleton,
  EmptyState,
  Banner,
  MenuItem,
  Button,
  MobilePageHeader,
  SelectField,
  useCompactTouch,
} from '@nennbox/ui';
import {
  loadTicket,
  loadTickets,
  ticketChanged,
  type Ticket,
  type TicketFilters,
} from './ticketsApi.js';
import { createPortal } from 'react-dom';
import { MobileShellContext } from '../shell/MobileShellContext.js';
import { ParkedTicketMail } from './TicketMailbox.js';
import { ticketTranslations } from './ticketTranslations.js';
import { MobileTicketFilter, MobileTicketList } from './MobileTickets.js';
import { TicketConversation } from './TicketConversation.js';
import { TicketCreate } from './TicketCreate.js';
import './tickets.css';

export function TicketInbox({
  portal = false,
  eventId,
  groupId,
  entryId,
  locale = 'de',
  writable = true,
  entries,
}: {
  portal?: boolean;
  eventId?: string;
  groupId?: string;
  entryId?: string;
  locale?: 'de' | 'en';
  writable?: boolean;
  entries?: { id: string; label: string }[];
}) {
  const { headerSlot } = useContext(MobileShellContext);
  const t = ticketTranslations[locale];
  const compact = useCompactTouch() && !portal;
  const [filters, setFilters] = useState<TicketFilters>({
    ...(eventId ? { eventId } : {}),
    ...(groupId ? { group: groupId } : {}),
    ...(entryId ? { entry: entryId } : {}),
  });
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [revision, setRevision] = useState(0);
  const requestKey = JSON.stringify([portal, filters, selectedId, revision]);
  const [result, setResult] = useState<{
    key: string;
    items?: Ticket[];
    selected?: Ticket;
    error?: boolean;
  } | null>(null);
  const current = result?.key === requestKey ? result : null;
  const items = current?.items ?? null;
  const selected = current?.selected ?? null;
  const error = current?.error ?? false;
  useEffect(() => {
    const controller = new AbortController();
    const read = selectedId
      ? loadTicket(portal, selectedId, controller.signal).then((value) => {
          if (!controller.signal.aborted) {
            setResult({ key: requestKey, selected: value });
            if (!portal) ticketChanged();
          }
        })
      : loadTickets(portal, filters, controller.signal).then((value) => {
          if (!controller.signal.aborted)
            setResult({ key: requestKey, items: value });
        });
    void read.catch(() => {
      if (!controller.signal.aborted)
        setResult({ key: requestKey, error: true });
    });
    return () => controller.abort();
  }, [portal, filters, selectedId, requestKey]);
  const refresh = async () => {
    setRevision((value) => value + 1);
    if (!portal) ticketChanged();
  };
  const listMenu =
    compact && !creating && !selectedId && writable && items?.length !== 0 ? (
      <Menu label="Aktionen für die Ticketliste">
        <MenuItem onClick={() => setCreating(true)}>{t.new}</MenuItem>
      </Menu>
    ) : null;
  return (
    <section
      className={
        compact && (selectedId || creating)
          ? 'nb-tickets nb-ticket-mobile-page'
          : 'nb-tickets'
      }
      aria-label={portal ? t.title : t.inbox}
    >
      {listMenu && (headerSlot ? createPortal(listMenu, headerSlot) : listMenu)}
      {compact && (selectedId || creating) && (
        <MobilePageHeader
          title={selected?.subject ?? (creating ? t.new : 'Ticket')}
          onBack={() => {
            setSelectedId(null);
            setCreating(false);
          }}
          backLabel="Zurück zu Tickets"
        />
      )}
      {!compact && <h2>{portal ? t.title : t.inbox}</h2>}
      {portal && <p>{t.intro}</p>}
      <div className="nb-ticket-actions">
        {!compact && (selectedId || creating) && (
          <Button
            variant="secondary"
            onClick={() => {
              setSelectedId(null);
              setCreating(false);
            }}
          >
            {t.back}
          </Button>
        )}
        {!creating &&
          !selectedId &&
          writable &&
          !compact &&
          items?.length !== 0 && (
            <Button onClick={() => setCreating(true)}>{t.new}</Button>
          )}
        {!creating && !compact && (
          <Button variant="secondary" onClick={() => void refresh()}>
            {t.refresh}
          </Button>
        )}
      </div>
      {!portal &&
        !selectedId &&
        !creating &&
        (compact ? (
          <MobileTicketFilter
            t={t}
            status={filters.status ?? ''}
            onChange={(status) =>
              setFilters((current) => ({ ...current, status }))
            }
          />
        ) : (
          <div className="nb-ticket-filters">
            <SelectField
              label={t.status}
              value={filters.status ?? ''}
              onChange={(event) =>
                setFilters((current) => ({
                  ...current,
                  status: event.target.value,
                }))
              }
            >
              <option value="">{t.all}</option>
              {(['open', 'waiting_participant', 'resolved'] as const).map(
                (status) => (
                  <option key={status} value={status}>
                    {t[status]}
                  </option>
                ),
              )}
            </SelectField>
          </div>
        ))}
      {error && (
        <Banner tone="error" title={t.error}>
          <Button variant="secondary" onClick={() => void refresh()}>
            {t.retry}
          </Button>
        </Banner>
      )}
      {creating ? (
        <TicketCreate
          portal={portal}
          t={t}
          {...(eventId ? { eventId } : {})}
          {...(groupId ? { groupId } : {})}
          {...(entryId ? { entryId } : {})}
          {...(entries ? { entries } : {})}
          onCreated={async (id) => {
            setCreating(false);
            setSelectedId(id);
            await refresh();
          }}
        />
      ) : selectedId ? (
        selected ? (
          <TicketConversation
            key={selected.id}
            ticket={selected}
            portal={portal}
            locale={locale}
            writable={writable}
            t={t}
            onSaved={refresh}
          />
        ) : (
          !error && <Skeleton label={t.loading} />
        )
      ) : items === null ? (
        !error && <Skeleton label={t.loading} />
      ) : items.length === 0 ? (
        <EmptyState
          title={t.empty}
          description={t.intro}
          action={
            writable ? (
              <Button onClick={() => setCreating(true)}>{t.new}</Button>
            ) : undefined
          }
        />
      ) : compact ? (
        <MobileTicketList t={t} items={items} onOpen={setSelectedId} />
      ) : (
        <ul className="nb-ticket-list">
          {items.map((ticket) => (
            <li key={ticket.id}>
              <Button variant="text" onClick={() => setSelectedId(ticket.id)}>
                {ticket.subject}
              </Button>
              <span>
                {(ticket.unreadCount ?? 0) > 0 && (
                  <strong>{ticket.unreadCount} · </strong>
                )}
                {t[ticket.status]}
                {!portal && <> · {ticket.participantEmail}</>}
              </span>
              <time dateTime={ticket.updatedAt}>
                {new Date(ticket.updatedAt).toLocaleString(
                  locale === 'de' ? 'de-DE' : 'en-GB',
                )}
              </time>
            </li>
          ))}
        </ul>
      )}
      {compact && !creating && !selectedId && (
        <ParkedTicketMail
          {...(eventId ? { eventId } : {})}
          writable={writable}
        />
      )}
    </section>
  );
}

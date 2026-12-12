import { useState } from 'react';
import {
  AppStatusPill,
  BottomSheet,
  FilterChips,
  MobileRow,
  SheetOptions,
} from '@nennbox/ui';
import type { Ticket } from './ticketsApi.js';
import type { TicketTranslations } from './ticketTranslations.js';

const statuses = ['open', 'waiting_participant', 'resolved'] as const;
const tone = {
  open: 'offen',
  waiting_participant: 'vor',
  resolved: 'zu',
} as const;

/** Phone: the status filter as a chip that opens a chooser sheet. */
export function MobileTicketFilter({
  t,
  status,
  onChange,
}: {
  t: TicketTranslations;
  status: string;
  onChange: (status: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const label = status ? t[status as (typeof statuses)[number]] : t.all;
  return (
    <>
      <FilterChips
        label={t.status}
        chips={[
          {
            id: 'status',
            label: `${t.status}: ${label}`,
            haspopup: true,
            onPress: () => setOpen(true),
          },
        ]}
      />
      <BottomSheet
        open={open}
        title={t.status}
        closeLabel="Schließen"
        onClose={() => setOpen(false)}
      >
        <SheetOptions
          label={t.status}
          value={status || 'all'}
          options={[
            { key: 'all', label: t.all },
            ...statuses.map((value) => ({
              key: value,
              label: t[value],
              tone: tone[value],
            })),
          ]}
          onChoose={(key) => {
            onChange(key === 'all' ? '' : key);
            setOpen(false);
          }}
        />
      </BottomSheet>
    </>
  );
}

const shortTime = (iso: string) => {
  const date = new Date(iso);
  const now = new Date();
  return date.toDateString() === now.toDateString()
    ? date.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' })
    : date.toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit' });
};

/** One compact row per ticket: subject, status and sender, time and unread count on the right. */
export function MobileTicketList({
  t,
  items,
  onOpen,
}: {
  t: TicketTranslations;
  items: Ticket[];
  onOpen: (id: string) => void;
}) {
  return (
    <ul className="nb-mrows nb-mgroup nb-mobile-tickets" aria-label={t.inbox}>
      {items.map((ticket) => {
        const unread = ticket.unreadCount ?? 0;
        return (
          <MobileRow
            key={ticket.id}
            title={ticket.subject}
            detail={
              <>
                <AppStatusPill status={tone[ticket.status]}>
                  {t[ticket.status]}
                </AppStatusPill>
                <span>
                  {' · '}
                  {ticket.participantEmail}
                </span>
              </>
            }
            tone={tone[ticket.status]}
            emphasis={unread > 0}
            value={shortTime(ticket.updatedAt)}
            valueNote={unread > 0 ? `${unread} neu` : undefined}
            onOpen={() => onOpen(ticket.id)}
          />
        );
      })}
    </ul>
  );
}

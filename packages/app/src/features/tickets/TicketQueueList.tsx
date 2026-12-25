import { AppButton } from '@nennbox/ui';
import type { Ticket } from './ticketsApi.js';
import { ticketTranslations } from './ticketTranslations.js';
import { ticketTime } from './TicketTimeline.js';
export function TicketQueueList({
  items,
  selectedId,
  members,
  onOpen,
}: {
  items: Ticket[];
  selectedId: string | null;
  members: { id: string; name: string }[];
  onOpen: (id: string) => void;
}) {
  return (
    <>
      <div className="nb-ticket-colhead">
        <span>Ticket / Betreff</span>
        <span>Status</span>
        <span>Zugewiesen</span>
        <span>Aktualisiert</span>
      </div>
      <ul className="nb-ticket-queue-list">
        {items.map((ticket) => (
          <li key={ticket.id}>
            <AppButton
              tone="ghost"
              className="nb-ticket-queue-row"
              aria-pressed={selectedId === ticket.id}
              onClick={() => onOpen(ticket.id)}
            >
              <span>
                <strong>{ticket.subject}</strong>
                <small>
                  {ticket.participantEmail}
                  {(ticket.unreadCount ?? 0) > 0 && (
                    <b> · {ticket.unreadCount} neu</b>
                  )}
                </small>
              </span>
              <span className={'nb-ticket-state state-' + ticket.status}>
                {ticketTranslations.de[ticket.status]}
              </span>
              <span className="nb-ticket-assigned">
                {members.find((member) => member.id === ticket.assigneeId)
                  ?.name ??
                  (ticket.assigneeId
                    ? 'Bisheriges Teammitglied'
                    : 'Nicht zugewiesen')}
              </span>
              <time dateTime={ticket.updatedAt}>
                {ticketTime(ticket.updatedAt)}
              </time>
            </AppButton>
          </li>
        ))}
      </ul>
      <p className="nb-ticket-list-foot">
        {items.length} Tickets
        {items.length === 200
          ? ' · Die ersten 200 Treffer – bitte Suche eingrenzen.'
          : ''}
      </p>
    </>
  );
}

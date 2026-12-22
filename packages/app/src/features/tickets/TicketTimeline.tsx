import type { Ticket } from './ticketsApi.js';
import { ticketTranslations as translations } from './ticketTranslations.js';

export const ticketTime = (value: string) =>
  new Date(value).toLocaleString('de-DE', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
export function TicketTimeline({
  ticket,
  members,
}: {
  ticket: Ticket;
  members: { id: string; name: string }[];
}) {
  const name = (id: unknown) =>
    !id
      ? 'Nicht zugewiesen'
      : (members.find((member) => member.id === id)?.name ??
        'Bisheriges Teammitglied');
  const changes = (ticket.audit ?? [])
    .filter(
      (item) =>
        item.action !== 'replied' || typeof item.changes.status === 'string',
    )
    .map((item) => ({
      id: item.id,
      time: item.occurredAt,
      note: true,
      title: item.action === 'created' ? 'Ticket erstellt' : 'Ticket geändert',
      body: [
        typeof item.changes.status === 'string'
          ? `Status: ${translations.de[item.changes.status as Ticket['status']] ?? item.changes.status}`
          : '',
        Object.hasOwn(item.changes, 'assigneeId')
          ? `Zuständig: ${name(item.changes.assigneeId)}`
          : '',
      ].filter(Boolean),
    }));
  const messages = (ticket.messages ?? []).map((item) => ({
    id: item.id,
    time: item.createdAt,
    note: false,
    title: `${translations.de[item.author]}${item.internal ? ' · Interne Notiz' : ''}`,
    body: item.body,
    internal: item.internal,
  }));
  const items = [...changes, ...messages].sort((a, b) =>
    b.time.localeCompare(a.time),
  );
  return (
    <section className="nb-ticket-history" aria-label="Verlauf">
      <h3>
        Verlauf <small>Nachrichten & Änderungen</small>
      </h3>
      <ol className="nb-ticket-timeline">
        {items.map((item) => (
          <li
            key={item.id}
            className={
              item.note
                ? 'nb-ticket-change'
                : 'internal' in item && item.internal
                  ? 'nb-ticket-note'
                  : 'nb-ticket-message'
            }
          >
            <div>
              <strong>{item.title}</strong>
              <time dateTime={item.time}>{ticketTime(item.time)}</time>
            </div>
            {item.body && (
              <p>
                {Array.isArray(item.body)
                  ? item.body.map((part, index) => (
                      <span key={part}>
                        {index > 0 && ' · '}
                        <span>{part}</span>
                      </span>
                    ))
                  : item.body}
              </p>
            )}
          </li>
        ))}
      </ol>
    </section>
  );
}

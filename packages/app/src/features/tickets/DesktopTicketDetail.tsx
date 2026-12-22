import { useState } from 'react';
import { TicketReplyForm, TicketStatusForm } from './TicketForms.js';
import {
  TicketSchema,
  ticketMutation,
  ticketRequest,
  type Ticket,
} from './ticketsApi.js';
import { ticketTranslations } from './ticketTranslations.js';
import { TicketTimeline } from './TicketTimeline.js';

export function DesktopTicketDetail({
  ticket,
  writable,
  members,
  onSaved,
}: {
  ticket: Ticket;
  writable: boolean;
  members: { id: string; name: string }[];
  onSaved: () => Promise<void>;
}) {
  const [status, setStatus] = useState(ticket.status);
  const [assignee, setAssignee] = useState(ticket.assigneeId ?? '');
  const [body, setBody] = useState('');
  const [internal, setInternal] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const [saved, setSaved] = useState(false);
  const mutate = async (path: string, value: unknown, method = 'POST') => {
    if (busy) return;
    setBusy(true);
    setError(false);
    setSaved(false);
    try {
      const result = await ticketRequest(
        false,
        '/' + encodeURIComponent(ticket.id) + path,
        ticketMutation(value, method),
      );
      const updated = TicketSchema.parse(result);
      setStatus(updated.status);
      setAssignee(updated.assigneeId ?? '');
      if (method === 'POST') setBody('');
      await onSaved();
      setSaved(true);
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  };
  return (
    <article className="nb-desktop-ticket-detail" aria-label={ticket.subject}>
      <h2>{ticket.subject}</h2>
      <p className="nb-ticket-contact">{ticket.participantEmail}</p>
      {writable ? (
        <TicketStatusForm
          t={ticketTranslations.de}
          locale="de"
          busy={busy}
          status={status}
          onStatus={setStatus}
          assignee={assignee}
          onAssignee={setAssignee}
          onSubmit={() =>
            void mutate('', { status, assigneeId: assignee || null }, 'PATCH')
          }
        />
      ) : (
        <p>
          {ticketTranslations.de[ticket.status]} ·{' '}
          {members.find((member) => member.id === ticket.assigneeId)?.name ??
            'Nicht zugewiesen'}
        </p>
      )}
      {ticket.entryId && (
        <a
          href={`/app?eventId=${encodeURIComponent(ticket.eventId)}&entryId=${encodeURIComponent(ticket.entryId)}`}
        >
          Zugehörige Nennung öffnen
        </a>
      )}
      {error && (
        <p role="alert">Änderung fehlgeschlagen. Bitte erneut versuchen.</p>
      )}
      {saved && <p role="status">Gespeichert.</p>}
      <TicketTimeline ticket={ticket} members={members} />
      {writable && (
        <TicketReplyForm
          t={ticketTranslations.de}
          portal={false}
          busy={busy}
          internal={internal}
          onInternal={setInternal}
          body={body}
          onBody={setBody}
          onSubmit={() =>
            void mutate('/messages', { body: body.trim(), internal })
          }
        />
      )}
    </article>
  );
}

import { useState } from 'react';
import { TicketAssignee } from './TicketMailbox.js';
import { Button, SelectField, Textarea } from '@nennbox/ui';
import { ticketMutation, ticketRequest, type Ticket } from './ticketsApi.js';
import type { TicketTranslations } from './ticketTranslations.js';

export function TicketConversation({
  ticket,
  portal,
  writable,
  t,
  locale,
  onSaved,
}: {
  ticket: Ticket;
  portal: boolean;
  writable: boolean;
  t: TicketTranslations;
  locale: 'de' | 'en';
  onSaved: () => Promise<void>;
}) {
  const [body, setBody] = useState('');
  const [internal, setInternal] = useState(false);
  const [status, setStatus] = useState(ticket.status);
  const [assignee, setAssignee] = useState(ticket.assigneeId ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const [saved, setSaved] = useState(false);
  const mutate = async (path: string, value: unknown, method = 'POST') => {
    if (busy) return;
    setBusy(true);
    setError(false);
    setSaved(false);
    try {
      await ticketRequest(
        portal,
        '/' + encodeURIComponent(ticket.id) + path,
        ticketMutation(value, method),
      );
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
    <section aria-label={ticket.subject}>
      <h3>{ticket.subject}</h3>
      <p>
        {t[ticket.status]}
        {!portal && <> · {ticket.participantEmail}</>}
      </p>
      <ol className="nb-ticket-thread">
        {(ticket.messages ?? [])
          .filter((message) => !portal || !message.internal)
          .map((message) => (
            <li
              key={message.id}
              className={message.internal ? 'nb-ticket-note' : undefined}
            >
              <div>
                <strong>{t[message.author]}</strong> ·{' '}
                <time dateTime={message.createdAt}>
                  {new Date(message.createdAt).toLocaleString(
                    locale === 'de' ? 'de-DE' : 'en-GB',
                  )}
                </time>
                {message.internal && <strong> · {t.internal}</strong>}
              </div>
              <p>{message.body}</p>
            </li>
          ))}
      </ol>
      {error && <p role="alert">{t.error}</p>}
      {saved && <p role="status">{t.saved}</p>}
      {writable && (
        <>
          {!portal && (
            <form
              className="nb-ticket-form"
              onSubmit={(event) => {
                event.preventDefault();
                void mutate(
                  '',
                  { status, assigneeId: assignee.trim() || null },
                  'PATCH',
                );
              }}
            >
              <SelectField
                label={t.status}
                value={status}
                disabled={busy}
                onChange={(event) =>
                  setStatus(event.target.value as Ticket['status'])
                }
              >
                {(['open', 'waiting_participant', 'resolved'] as const).map(
                  (value) => (
                    <option key={value} value={value}>
                      {t[value]}
                    </option>
                  ),
                )}
              </SelectField>
              <TicketAssignee
                value={assignee}
                disabled={busy}
                onChange={setAssignee}
                locale={locale}
              />
              <Button type="submit" variant="secondary" disabled={busy}>
                {t.save}
              </Button>
            </form>
          )}
          <form
            className="nb-ticket-form"
            onSubmit={(event) => {
              event.preventDefault();
              if (body.trim())
                void mutate('/messages', {
                  body: body.trim(),
                  ...(!portal ? { internal } : {}),
                });
            }}
          >
            {!portal && (
              <SelectField
                label={t.body}
                value={internal ? 'internal' : 'reply'}
                disabled={busy}
                onChange={(event) =>
                  setInternal(event.target.value === 'internal')
                }
              >
                <option value="reply">{t.reply}</option>
                <option value="internal">{t.internal}</option>
              </SelectField>
            )}
            <Textarea
              label={internal && !portal ? t.internal : t.body}
              hint={internal && !portal ? t.internalHint : undefined}
              value={body}
              required
              maxLength={10000}
              rows={5}
              disabled={busy}
              onChange={(event) => setBody(event.target.value)}
            />
            <Button type="submit" disabled={busy || !body.trim()}>
              {busy ? t.writing : internal && !portal ? t.note : t.reply}
            </Button>
          </form>
        </>
      )}
    </section>
  );
}

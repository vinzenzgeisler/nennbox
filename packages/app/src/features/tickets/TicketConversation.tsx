import { useState } from 'react';
import {
  AppButton,
  AppStatusPill,
  BottomSheet,
  DetailActionBar,
  useCompactTouch,
} from '@nennbox/ui';
import { TicketReplyForm, TicketStatusForm } from './TicketForms.js';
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
  const compact = useCompactTouch() && !portal;
  const [sheet, setSheet] = useState<'reply' | 'status' | null>(null);
  const closeLabel = locale === 'de' ? 'Schließen' : 'Close';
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
      setSheet(null);
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  };
  const errorNote = error && <p role="alert">{t.error}</p>;
  const statusForm = (
    <TicketStatusForm
      t={t}
      locale={locale}
      busy={busy}
      status={status}
      onStatus={setStatus}
      assignee={assignee}
      onAssignee={setAssignee}
      onSubmit={() =>
        void mutate(
          '',
          { status, assigneeId: assignee.trim() || null },
          'PATCH',
        )
      }
    />
  );
  const replyForm = (
    <TicketReplyForm
      t={t}
      portal={portal}
      busy={busy}
      internal={internal}
      onInternal={setInternal}
      body={body}
      onBody={setBody}
      onSubmit={() =>
        void mutate('/messages', {
          body: body.trim(),
          ...(!portal ? { internal } : {}),
        })
      }
    />
  );
  return (
    <section
      className={compact ? 'nb-mobile-ticket-detail' : undefined}
      aria-label={ticket.subject}
    >
      <h3>{ticket.subject}</h3>
      <p>
        {compact ? (
          <AppStatusPill
            status={
              ticket.status === 'resolved'
                ? 'zu'
                : ticket.status === 'open'
                  ? 'offen'
                  : 'vor'
            }
          >
            {t[ticket.status]}
          </AppStatusPill>
        ) : (
          t[ticket.status]
        )}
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
      {!(compact && sheet) && errorNote}
      {saved && <p role="status">{t.saved}</p>}
      {writable &&
        (compact ? (
          <>
            <DetailActionBar edge label="Aktionen zum Ticket">
              <AppButton tone="primary" onClick={() => setSheet('reply')}>
                {locale === 'de' ? 'Antwort schreiben' : 'Write reply'}
              </AppButton>
              {!portal && (
                <AppButton
                  tone="secondary"
                  aria-haspopup="dialog"
                  onClick={() => setSheet('status')}
                >
                  {t.status} <span aria-hidden="true">⌄</span>
                </AppButton>
              )}
            </DetailActionBar>
            <BottomSheet
              open={sheet === 'reply'}
              title={internal && !portal ? t.internal : t.reply}
              closeLabel={closeLabel}
              onClose={() => setSheet(null)}
            >
              {errorNote}
              {replyForm}
            </BottomSheet>
            <BottomSheet
              open={sheet === 'status'}
              title={t.status}
              closeLabel={closeLabel}
              onClose={() => setSheet(null)}
            >
              {errorNote}
              {statusForm}
            </BottomSheet>
          </>
        ) : (
          <>
            {!portal && statusForm}
            {replyForm}
          </>
        ))}
    </section>
  );
}

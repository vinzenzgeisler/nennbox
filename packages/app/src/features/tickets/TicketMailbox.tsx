import { useEffect, useState } from 'react';
import {
  BottomSheet,
  Button,
  MobileRow,
  MobileGlyph,
  SelectField,
  useCompactTouch,
} from '@nennbox/ui';
import { loadTickets, ticketMutation, type Ticket } from './ticketsApi.js';
import { adminFetch } from '../../auth.js';
type Parked = {
  messageId: string;
  status: 'parked' | 'failed';
  reason: string | null;
  sender: string | null;
  subject: string | null;
  body: string | null;
  createdAt: string;
};
type Assignee = { id: string; name: string };
export function TicketAssignee({
  value,
  disabled,
  onChange,
  locale,
}: {
  value: string;
  disabled: boolean;
  onChange: (value: string) => void;
  locale: 'de' | 'en';
}) {
  const [members, setMembers] = useState<Assignee[]>([]);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    void adminFetch('/admin/ticket-mailbox/assignees', {
      signal: controller.signal,
    })
      .then(async (response) => {
        if (!response.ok) throw new Error();
        return response.json() as Promise<Assignee[]>;
      })
      .then(setMembers)
      .catch(() => {
        if (!controller.signal.aborted) setFailed(true);
      });
    return () => controller.abort();
  }, []);
  const en = locale === 'en';
  return (
    <div>
      <SelectField
        label={en ? 'Assigned to' : 'Zuständig'}
        value={value}
        disabled={disabled || failed}
        onChange={(event) => onChange(event.target.value)}
      >
        <option value="">{en ? 'Unassigned' : 'Nicht zugewiesen'}</option>
        {value && !members.some((member) => member.id === value) && (
          <option value={value}>
            {en ? 'Previous team member' : 'Bisheriges Teammitglied'}
          </option>
        )}
        {members.map((member) => (
          <option key={member.id} value={member.id}>
            {member.name}
          </option>
        ))}
      </SelectField>
      {failed && (
        <p role="alert">
          {en
            ? 'Team could not be loaded.'
            : 'Das Team konnte nicht geladen werden.'}
        </p>
      )}
    </div>
  );
}
const reasons: Record<string, string> = {
  'sender-unverified':
    'Absender konnte nicht bestätigt werden (keine DMARC-Prüfung).',
  'sender-mismatch': 'Absender passt nicht zur Teilnehmer-Adresse.',
  'ambiguous-route': 'Mehrere Zuordnungen in einer Mail.',
  'ticket-unavailable': 'Ticket oder Veranstaltung nicht mehr verfügbar.',
  'source-unresolved': 'Bezug zur ursprünglichen Mail nicht auflösbar.',
  unroutable: 'Kein Ticket-Bezug in den Empfängern.',
  'empty-or-invalid-text': 'Kein lesbarer Text (z. B. nur HTML).',
  'text-too-large': 'Text zu lang.',
  'raw-too-large': 'Mail zu groß.',
  'automatic-mail': 'Automatische Nachricht.',
  'attachments-not-supported': 'Anhänge werden nicht unterstützt.',
  'ambiguous-sender': 'Mehrdeutiger Absender.',
  'invalid-message-id': 'Ungültige Nachrichten-Kennung.',
  'invalid-address': 'Ungültige Adresse.',
  'processing-error': 'Verarbeitungsfehler.',
  'invalid-mail': 'Mail nicht lesbar.',
};
function ParkedItem({
  item,
  tickets,
  writable,
  onDone,
}: {
  item: Parked;
  tickets: Ticket[];
  writable: boolean;
  onDone: () => void;
}) {
  const [target, setTarget] = useState('');
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const act = (path: string, body: object) => {
    setBusy(true);
    setFailed(false);
    void adminFetch('/admin/ticket-mailbox/parked/' + path, {
      credentials: 'same-origin',
      ...ticketMutation({ messageId: item.messageId, ...body }),
    })
      .then((response) => {
        if (!response.ok) throw new Error();
        onDone();
      })
      .catch(() => setFailed(true))
      .finally(() => setBusy(false));
  };
  return (
    <li>
      <strong>{item.subject || 'Ohne Betreff'}</strong>
      <span>
        {item.sender || 'Unbekannter Absender'} ·{' '}
        {new Date(item.createdAt).toLocaleString('de-DE')}
        {item.status === 'failed' ? ' · nicht verarbeitet' : ''}
      </span>
      {item.reason && (
        <span>{reasons[item.reason] ?? 'Nicht zugeordnet.'}</span>
      )}
      {item.body && <p style={{ whiteSpace: 'pre-wrap' }}>{item.body}</p>}
      {failed && <p role="alert">Aktion fehlgeschlagen.</p>}
      {writable && (
        <div>
          <SelectField
            label="Ticket"
            value={target}
            disabled={busy}
            onChange={(event) => setTarget(event.target.value)}
          >
            <option value="">Ticket wählen</option>
            {tickets.map((ticket) => (
              <option key={ticket.id} value={ticket.id}>
                {ticket.subject}
              </option>
            ))}
          </SelectField>
          <Button
            disabled={busy || !target}
            onClick={() => act('assign', { ticketId: target })}
          >
            Als interne Notiz zuordnen
          </Button>
          <Button disabled={busy} onClick={() => act('discard', {})}>
            Verwerfen
          </Button>
        </div>
      )}
    </li>
  );
}
export function ParkedTicketMail({
  eventId,
  writable = false,
  inline = false,
}: {
  eventId?: string;
  writable?: boolean;
  inline?: boolean;
}) {
  const compact = useCompactTouch();
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<Parked[] | null>(null);
  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [failed, setFailed] = useState(false);
  const [version, setVersion] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    void adminFetch('/admin/ticket-mailbox/parked', {
      signal: controller.signal,
    })
      .then(async (response) => {
        if (!response.ok) throw new Error();
        return response.json() as Promise<Parked[]>;
      })
      .then(setItems)
      .catch(() => {
        if (!controller.signal.aborted) setFailed(true);
      });
    if (writable && eventId)
      void loadTickets(false, { eventId }, controller.signal)
        .then(setTickets)
        .catch(() => undefined);
    return () => controller.abort();
  }, [version, eventId, writable]);
  const content = (
    <>
      <p>
        Diese Mails wurden nicht in eine Teilnehmer-Unterhaltung übernommen,
        weil der Absender nicht bestätigt, der Bezug unklar oder die Mail nicht
        lesbar war. Prüfe Absender und Bezug, ordne sie einem Ticket zu oder
        verwirf sie. Inhalte werden nach 30 Tagen gelöscht.
      </p>
      {failed ? (
        <p role="alert">E-Mails konnten nicht geladen werden.</p>
      ) : items === null ? (
        <p role="status">Wird geladen …</p>
      ) : items.length === 0 ? (
        <p>Keine ungeklärten E-Mails.</p>
      ) : (
        <ul className="nb-ticket-list">
          {items.map((item) => (
            <ParkedItem
              key={item.messageId}
              item={item}
              tickets={tickets}
              writable={writable}
              onDone={() => setVersion((value) => value + 1)}
            />
          ))}
        </ul>
      )}
    </>
  );
  if (inline)
    return <section aria-label="Unzugeordnete E-Mails">{content}</section>;
  return compact ? (
    <>
      <ul className="nb-mrows nb-mgroup nb-ticket-mail-group">
        <MobileRow
          title="Nicht zugeordnete E-Mails"
          value={
            <span className="nb-ticket-mail-count">
              {failed ? '!' : items === null ? '…' : String(items.length)}
              <MobileGlyph name="chevron" />
            </span>
          }
          onOpen={() => setOpen(true)}
        />
      </ul>
      <BottomSheet
        open={open}
        title="Nicht zugeordnete E-Mails"
        closeLabel="Schließen"
        onClose={() => setOpen(false)}
      >
        {content}
      </BottomSheet>
    </>
  ) : (
    <details>
      <summary>
        Nicht zugeordnete E-Mails
        {items?.length ? ' (' + items.length + ')' : ''}
      </summary>
      {content}
    </details>
  );
}

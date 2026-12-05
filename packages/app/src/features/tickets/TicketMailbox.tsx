import { useEffect, useState } from 'react';
import { SelectField } from '@nennbox/ui';
import { adminFetch } from '../../auth.js';
type Parked = {
  messageId: string;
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
export function ParkedTicketMail() {
  const [items, setItems] = useState<Parked[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!open) return;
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
    return () => controller.abort();
  }, [open]);
  return (
    <details onToggle={(event) => setOpen(event.currentTarget.open)}>
      <summary>Nicht zugeordnete E-Mail-Antworten</summary>
      <p>
        Diese Antworten wurden nicht in eine Teilnehmer-Unterhaltung übernommen.
        Prüfe Absender und Bezug, bevor du außerhalb der App antwortest. Inhalte
        werden spätestens nach 30 Tagen gelöscht.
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
            <li key={item.messageId}>
              <strong>{item.subject || 'Ohne Betreff'}</strong>
              <span>
                {item.sender || 'Unbekannter Absender'} ·{' '}
                {new Date(item.createdAt).toLocaleString('de-DE')}
              </span>
              <p style={{ whiteSpace: 'pre-wrap' }}>{item.body}</p>
            </li>
          ))}
        </ul>
      )}
    </details>
  );
}

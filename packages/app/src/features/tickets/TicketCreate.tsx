import { useState } from 'react';
import { Button, Field, SelectField, Textarea } from '@nennbox/ui';
import { TicketSchema, ticketMutation, ticketRequest } from './ticketsApi.js';
import type { TicketTranslations } from './ticketTranslations.js';

export function TicketCreate({
  portal,
  eventId,
  groupId,
  entryId,
  entries,
  t,
  onCreated,
}: {
  portal: boolean;
  eventId?: string;
  groupId?: string;
  entryId?: string;
  entries?: { id: string; label: string }[];
  t: TicketTranslations;
  onCreated: (id: string) => Promise<void>;
}) {
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const [email, setEmail] = useState('');
  const group = groupId ?? '';
  const [entry, setEntry] = useState(entryId ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  return (
    <form
      className="nb-ticket-form"
      onSubmit={(event) => {
        event.preventDefault();
        if (busy || !subject.trim() || !body.trim()) return;
        setBusy(true);
        setError(false);
        void ticketRequest(
          portal,
          '',
          ticketMutation({
            subject: subject.trim(),
            body: body.trim(),
            ...(entry.trim() ? { entryId: entry.trim() } : {}),
            ...(!portal
              ? {
                  eventId,
                  ...(group.trim()
                    ? { registrationGroupId: group.trim() }
                    : {}),
                  participantEmail: email.trim(),
                }
              : {}),
          }),
        )
          .then((payload) => onCreated(TicketSchema.parse(payload).id))
          .catch(() => setError(true))
          .finally(() => setBusy(false));
      }}
    >
      <h3>{t.new}</h3>
      {portal && <p role="note">{t.healthHint}</p>}
      {error && <p role="alert">{t.error}</p>}
      {!portal && (
        <>
          <Field
            label={t.email}
            type="email"
            required
            value={email}
            disabled={busy}
            onChange={(event) => setEmail(event.target.value)}
          />
        </>
      )}
      {portal && (
        <SelectField
          label={t.entryLabel}
          value={entry}
          disabled={busy}
          onChange={(event) => setEntry(event.target.value)}
        >
          <option value="">{t.choose}</option>
          {entries?.map((item) => (
            <option key={item.id} value={item.id}>
              {item.label}
            </option>
          ))}
        </SelectField>
      )}
      <Field
        label={t.subject}
        required
        maxLength={200}
        value={subject}
        disabled={busy}
        onChange={(event) => setSubject(event.target.value)}
      />
      <Textarea
        label={t.body}
        required
        maxLength={10000}
        rows={5}
        value={body}
        disabled={busy}
        onChange={(event) => setBody(event.target.value)}
      />
      <Button type="submit" disabled={busy || !subject.trim() || !body.trim()}>
        {busy ? t.writing : t.send}
      </Button>
    </form>
  );
}

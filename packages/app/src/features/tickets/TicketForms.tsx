import { Button, SelectField, Textarea } from '@nennbox/ui';
import { TicketAssignee } from './TicketMailbox.js';
import type { Ticket } from './ticketsApi.js';
import type { TicketTranslations } from './ticketTranslations.js';

const statuses = ['open', 'waiting_participant', 'resolved'] as const;

/** Status and assignee of a ticket (team side). Shared by the page and the phone sheet. */
export function TicketStatusForm({
  t,
  locale,
  busy,
  status,
  onStatus,
  assignee,
  onAssignee,
  onSubmit,
}: {
  t: TicketTranslations;
  locale: 'de' | 'en';
  busy: boolean;
  status: Ticket['status'];
  onStatus: (value: Ticket['status']) => void;
  assignee: string;
  onAssignee: (value: string) => void;
  onSubmit: () => void;
}) {
  return (
    <form
      className="nb-ticket-form"
      onSubmit={(event) => {
        event.preventDefault();
        onSubmit();
      }}
    >
      <SelectField
        label={t.status}
        value={status}
        disabled={busy}
        onChange={(event) => onStatus(event.target.value as Ticket['status'])}
      >
        {statuses.map((value) => (
          <option key={value} value={value}>
            {t[value]}
          </option>
        ))}
      </SelectField>
      <TicketAssignee
        value={assignee}
        disabled={busy}
        onChange={onAssignee}
        locale={locale}
      />
      <Button type="submit" variant="secondary" disabled={busy}>
        {t.save}
      </Button>
    </form>
  );
}

/** Reply or internal note. Shared by the page and the phone sheet. */
export function TicketReplyForm({
  t,
  portal,
  busy,
  internal,
  onInternal,
  body,
  onBody,
  onSubmit,
}: {
  t: TicketTranslations;
  portal: boolean;
  busy: boolean;
  internal: boolean;
  onInternal: (value: boolean) => void;
  body: string;
  onBody: (value: string) => void;
  onSubmit: () => void;
}) {
  return (
    <form
      className="nb-ticket-form"
      onSubmit={(event) => {
        event.preventDefault();
        if (body.trim()) onSubmit();
      }}
    >
      {!portal && (
        <SelectField
          label={t.kind}
          value={internal ? 'internal' : 'reply'}
          disabled={busy}
          onChange={(event) => onInternal(event.target.value === 'internal')}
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
        onChange={(event) => onBody(event.target.value)}
      />
      <Button type="submit" disabled={busy || !body.trim()}>
        {busy ? t.writing : internal && !portal ? t.note : t.reply}
      </Button>
    </form>
  );
}

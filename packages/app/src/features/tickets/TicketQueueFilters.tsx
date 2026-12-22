import { SelectField, TextInput } from '@nennbox/ui';
import type { TicketFilters } from './ticketsApi.js';
import { ticketTranslations } from './ticketTranslations.js';
export function TicketQueueFilters({
  filters,
  mine,
  members,
  events,
  onChange,
}: {
  filters: TicketFilters;
  mine: boolean;
  members: { id: string; name: string }[];
  events: { id: string; name: string }[];
  onChange: (key: keyof TicketFilters, value: string) => void;
}) {
  return (
    <>
      <div className="nb-ticket-queue-filters">
        <TextInput
          label="Tickets suchen"
          placeholder="Betreff oder E-Mail"
          value={filters.search ?? ''}
          onChange={(event) => onChange('search', event.target.value)}
        />
        <SelectField
          label="Status"
          value={filters.status ?? ''}
          onChange={(event) => onChange('status', event.target.value)}
        >
          <option value="">Alle</option>
          {(['open', 'waiting_participant', 'resolved'] as const).map(
            (value) => (
              <option key={value} value={value}>
                {ticketTranslations.de[value]}
              </option>
            ),
          )}
        </SelectField>
        <SelectField
          label="Zugewiesen"
          value={mine ? 'me' : (filters.assignee ?? '')}
          disabled={mine}
          onChange={(event) => onChange('assignee', event.target.value)}
        >
          <option value="">Alle</option>
          <option value="me">Mir zugewiesen</option>
          <option value="unassigned">Nicht zugewiesen</option>
          {members.map((member) => (
            <option key={member.id} value={member.id}>
              {member.name}
            </option>
          ))}
        </SelectField>
        <SelectField
          label="Veranstaltung"
          value={filters.eventId ?? ''}
          onChange={(event) => onChange('eventId', event.target.value)}
        >
          <option value="">Alle Veranstaltungen</option>
          {events.map((event) => (
            <option value={event.id} key={event.id}>
              {event.name}
            </option>
          ))}
        </SelectField>
        <SelectField
          label="Alter seit Aktualisierung"
          value={filters.olderThanDays ?? ''}
          onChange={(event) => onChange('olderThanDays', event.target.value)}
        >
          <option value="">Alle</option>
          <option value="3">Älter als 3 Tage</option>
          <option value="7">Älter als 7 Tage</option>
          <option value="30">Älter als 30 Tage</option>
        </SelectField>
      </div>
      <div className="nb-ticket-sort">
        <SelectField
          label="Sortierung"
          value={filters.sort ?? 'updated'}
          onChange={(event) => onChange('sort', event.target.value)}
        >
          <option value="updated">Zuletzt aktualisiert ↓</option>
          <option value="oldest">Längste Wartezeit zuerst</option>
          <option value="created">Neueste Tickets zuerst</option>
        </SelectField>
      </div>
    </>
  );
}

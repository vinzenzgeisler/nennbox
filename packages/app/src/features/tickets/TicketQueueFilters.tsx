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
          placeholder="Tickets suchen"
          value={filters.search ?? ''}
          onChange={(event) => onChange('search', event.target.value)}
        />
        <SelectField
          label="Status"
          value={filters.status ?? ''}
          onChange={(event) => onChange('status', event.target.value)}
        >
          <option value="">Status: Alle</option>
          {(['open', 'waiting_participant', 'resolved'] as const).map(
            (value) => (
              <option key={value} value={value}>
                Status: {ticketTranslations.de[value]}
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
          <option value="">Zugewiesen: Alle</option>
          <option value="me">Zugewiesen: Mir zugewiesen</option>
          <option value="unassigned">Zugewiesen: Nicht zugewiesen</option>
          {members.map((member) => (
            <option key={member.id} value={member.id}>
              Zugewiesen: {member.name}
            </option>
          ))}
        </SelectField>
        <SelectField
          label="Veranstaltung"
          value={filters.eventId ?? ''}
          onChange={(event) => onChange('eventId', event.target.value)}
        >
          <option value="">Veranstaltung: Alle</option>
          {events.map((event) => (
            <option value={event.id} key={event.id}>
              Veranstaltung: {event.name}
            </option>
          ))}
        </SelectField>
        <SelectField
          label="Alter seit Aktualisierung"
          value={filters.olderThanDays ?? ''}
          onChange={(event) => onChange('olderThanDays', event.target.value)}
        >
          <option value="">Alter: Alle</option>
          <option value="3">Alter: Älter als 3 Tage</option>
          <option value="7">Alter: Älter als 7 Tage</option>
          <option value="30">Alter: Älter als 30 Tage</option>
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

import { AppSelect } from '@nennbox/ui';
import { useEventScoped } from '../shell/SessionPermissions.js';

export function RegistrationFormScope({
  scope,
  onChange,
  eventId,
  inheritedFields,
}: {
  scope: 'organization' | 'event';
  onChange: (scope: 'organization' | 'event') => void;
  eventId: string;
  inheritedFields: boolean;
}) {
  const eventScoped = useEventScoped();
  return (
    <>
      <AppSelect
        label="Geltungsbereich"
        value={scope}
        onChange={(event) => onChange(event.target.value as typeof scope)}
      >
        {!eventScoped && <option value="organization">Organisation</option>}
        <option value="event" disabled={!eventId}>
          Diese Veranstaltung
        </option>
      </AppSelect>
      <small>
        {scope === 'organization'
          ? 'Standardwerte für alle Veranstaltungen der Organisation.'
          : inheritedFields
            ? 'Formularfelder von der Organisation übernommen.'
            : 'Eigene Feldwerte · überschreibt Organisation.'}
      </small>
      {scope === 'event' && (
        <small>Änderungen gelten nur für diese Veranstaltung.</small>
      )}
    </>
  );
}

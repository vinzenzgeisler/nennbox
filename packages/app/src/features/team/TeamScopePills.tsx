import { AppChip } from '@nennbox/ui';

const visible = 2;

/** “Ganzer Verein” or the event names a grant covers, calmly shortened to “+2”. */
export function TeamScopePills({
  scopeKind,
  events,
}: {
  scopeKind: 'organization' | 'event';
  events: ReadonlyArray<{ id: string; name: string }>;
}) {
  if (scopeKind === 'organization' || !events.length)
    return <AppChip>Ganzer Verein</AppChip>;
  const hidden = events.slice(visible);
  return (
    <>
      {events.slice(0, visible).map((event) => (
        <AppChip key={event.id}>{event.name}</AppChip>
      ))}
      {hidden.length > 0 && (
        <span title={hidden.map((event) => event.name).join(', ')}>
          <AppChip>+{hidden.length}</AppChip>
        </span>
      )}
    </>
  );
}

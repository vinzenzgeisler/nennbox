import { useCompactTouch } from '@nennbox/ui';
import { LegalEnablingHint } from '../legal/LegalEnablingHint.js';
import { DesktopTicketQueue } from './DesktopTicketQueue.js';
import { TicketInbox } from './TicketInbox.js';
import { useSessionPermission } from '../shell/SessionPermissions.js';

export function AdminTickets({ eventId }: { eventId: string }) {
  const compact = useCompactTouch();
  const writable = useSessionPermission('ticket:write');
  const query = new URLSearchParams(location.search);
  if (!eventId) return <p>Bitte wähle eine Veranstaltung.</p>;
  return (
    <>
      {!compact && <LegalEnablingHint kind="privacy" />}
      {compact ? (
        <TicketInbox
          key={eventId + query.toString()}
          eventId={eventId}
          writable={writable}
          {...(query.get('entry') ? { entryId: query.get('entry')! } : {})}
          {...(query.get('group') ? { groupId: query.get('group')! } : {})}
        />
      ) : (
        <DesktopTicketQueue
          key={eventId + query.get('entry') + query.get('group')}
          eventId={eventId}
          writable={writable}
          {...(query.get('entry') ? { entryId: query.get('entry')! } : {})}
          {...(query.get('group') ? { groupId: query.get('group')! } : {})}
        />
      )}
    </>
  );
}

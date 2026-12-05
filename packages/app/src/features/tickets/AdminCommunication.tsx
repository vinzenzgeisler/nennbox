import { AdminMessages } from '../messages/AdminMessages.js';
import type { MessageSeed } from '../messages/messageSeed.js';
import { AdminTickets } from './AdminTickets.js';

export function AdminCommunication({
  view,
  eventId,
  seed,
}: {
  view: 'messages' | 'tickets';
  eventId: string;
  seed?: MessageSeed | undefined;
}) {
  return view === 'tickets' ? (
    <AdminTickets eventId={eventId} />
  ) : (
    <AdminMessages key={eventId} eventId={eventId} seed={seed} />
  );
}

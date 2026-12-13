import { TicketInbox } from './TicketInbox.js';
import { usePortalLocale } from '../driver-portal/PortalLocale.js';
import type { Entry } from '../driver-portal/driverPortalTypes.js';

/** Mounted only in the full, authenticated portal, never in the erasure-only view. */
export function PortalTickets({
  entries,
  writable = true,
}: {
  entries: Entry[];
  writable?: boolean;
}) {
  const { locale } = usePortalLocale();
  return (
    <TicketInbox
      portal
      writable={writable}
      locale={locale}
      entries={entries.map((entry) => ({
        id: entry.id,
        label: [entry.className, entry.startNumber, entry.vehicle]
          .filter(Boolean)
          .join(' · '),
      }))}
    />
  );
}

import { Banner } from '@nennbox/ui';
import type { View } from './driverPortalTypes.js';
import { usePortalLocale } from './PortalLocale.js';

/** Describes the existing group projection; never grants access to other registrations. */
export function DriverPortalLifecycle({ view }: { view: View }) {
  const { locale } = usePortalLocale();
  const de = locale === 'de';
  const archived = view.eventStatus === 'archived';
  const ended = view.endsOn < new Date().toISOString().slice(0, 10);
  const rejected = view.entries.some(
    (entry) => entry.statusCategory === 'rejected',
  );
  const withdrawn = view.entries.some(
    (entry) => entry.statusCategory === 'withdrawn',
  );
  return (
    <>
      {(archived || ended || view.eventStatus === 'completed') && (
        <Banner
          variant="line"
          tone="info"
          title={de ? 'Die Veranstaltung ist beendet' : 'The event has ended'}
        >
          {archived
            ? de
              ? 'Diese Veranstaltung ist archiviert. Deine Nennung, Nachrichten und Zahlungsbelege bleiben hier zum Nachlesen. Änderungen und neue Nachrichten sind nicht mehr möglich.'
              : 'This event is archived. Your entry, messages and payment receipts remain available to read. Changes and new messages are no longer possible.'
            : de
              ? 'Dein Status und Zahlungsstand bleiben hier sichtbar. Du kannst deine Belege abrufen und das Nennbüro über Fragen kontaktieren. Noch verfügbare Änderungen findest du bei deiner Nennung.'
              : 'Your status and payment balance remain visible. You can download your receipts and contact the office with questions. Any changes still available are shown with your entry.'}
        </Banner>
      )}
      {rejected && (
        <Banner
          variant="line"
          tone="info"
          title={
            de ? 'Absage durch das Nennbüro' : 'Entry declined by the office'
          }
        >
          {de
            ? 'Dieser Start wurde nicht zugelassen. Deinen Status, Nachrichten und Zahlungsbelege kannst du weiterhin einsehen. Bei Fragen oder zu einer möglichen Erstattung wende dich über Fragen an das Nennbüro; eine erneute Zulassung kannst du hier nicht selbst auslösen.'
            : 'This entry was not accepted. You can still read your status, messages and payment receipts. Contact the office through Questions about this decision or a possible refund; you cannot accept the entry yourself.'}
        </Banner>
      )}
      {withdrawn && (
        <Banner
          variant="line"
          tone="info"
          title={de ? 'Zurückgezogene Nennung' : 'Withdrawn entry'}
        >
          {de
            ? 'Der Rückzug kann hier nicht rückgängig gemacht werden. Weitere Starts dieser Anmeldung bleiben bestehen. Eine Erstattung erfolgt nicht automatisch; darüber entscheidet das Nennbüro.'
            : 'Withdrawal cannot be undone here. Other entries in this registration remain active. Refunds are not automatic; the office decides.'}
        </Banner>
      )}
    </>
  );
}

import {
  ParticipantCard,
  ParticipantHeading,
  ParticipantRecord,
  Stack,
} from '@nennbox/ui';
import { PortalTickets } from '../tickets/PortalTickets.js';
import { usePortalLocale } from './PortalLocale.js';
import { portalTranslations } from './portalTranslations.js';
import type { View } from './driverPortalTypes.js';

/** Only scoped, already delivered messages; ticket writes remain server-authorized. */
export function DriverPortalMessages({ view }: { view: View }) {
  const { locale } = usePortalLocale();
  const de = locale === 'de';
  const t = portalTranslations[locale];
  return (
    <Stack gap={6}>
      <ParticipantHeading
        eyebrow={view.eventName}
        title={de ? 'Nachrichten und Fragen' : 'Messages and questions'}
        description={
          de
            ? 'Mitteilungen vom Nennbüro und deine Fragen zur Teilnahme.'
            : 'Updates from the entry office and your questions about taking part.'
        }
      />
      <ParticipantCard title={t.organiser}>
        {view.messages.length ? (
          view.messages.map((message, index) => (
            <ParticipantRecord key={index} title={message.subject}>
              {message.sentAt && (
                <p>
                  <time dateTime={message.sentAt}>
                    {new Intl.DateTimeFormat(
                      locale === 'de' ? 'de-DE' : 'en-GB',
                      { dateStyle: 'medium', timeStyle: 'short' },
                    ).format(new Date(message.sentAt))}
                  </time>
                </p>
              )}
              <p>{message.body}</p>
            </ParticipantRecord>
          ))
        ) : (
          <p>{t.noMessages}</p>
        )}
      </ParticipantCard>
      <ParticipantCard>
        <PortalTickets
          entries={view.entries}
          writable={view.eventStatus !== 'archived'}
        />
      </ParticipantCard>
    </Stack>
  );
}

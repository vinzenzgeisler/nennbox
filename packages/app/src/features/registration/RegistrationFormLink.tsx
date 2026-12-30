import { AppButtonLink } from '@nennbox/ui';
import { detectAuthLocale } from '../signin/signin-copy.js';

export type PublicEventRef = { slug: string; status: string };

/** The public form is linked only for published events. */
export function RegistrationFormLink({
  event,
}: {
  event?: PublicEventRef | undefined;
}) {
  if (!event) return null;
  const published = event.status === 'open';
  const de = detectAuthLocale() === 'de';
  return (
    <AppButtonLink
      tone="primary"
      href={
        published
          ? `/events/${encodeURIComponent(event.slug)}/register`
          : `/app/events/${encodeURIComponent(event.slug)}/settings/form/preview`
      }
      target="_blank"
      rel="noopener noreferrer"
    >
      {published
        ? de
          ? 'Formular öffnen'
          : 'Open form'
        : de
          ? 'Formular-Vorschau'
          : 'Form preview'}
    </AppButtonLink>
  );
}

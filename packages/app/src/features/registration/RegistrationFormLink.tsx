import { AppButtonLink } from '@nennbox/ui';

export type PublicEventRef = { slug: string; status: string };

/**
 * Main action in the page header: the public form of a published event.
 * A preview for unpublished events needs an admin-only form endpoint and is not built yet.
 */
export function RegistrationFormLink({
  event,
}: {
  event?: PublicEventRef | undefined;
}) {
  if (event?.status !== 'open') return null;
  return (
    <AppButtonLink
      tone="primary"
      href={`/events/${encodeURIComponent(event.slug)}/register`}
      target="_blank"
      rel="noopener noreferrer"
    >
      Formular öffnen
    </AppButtonLink>
  );
}

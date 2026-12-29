import { AppSection } from '@nennbox/ui';

/** The form settings are the only editor for participant change rights. */
export function DriverPortalSettings({
  slug,
}: {
  eventId: string;
  slug: string;
}) {
  return (
    <AppSection appearance="card" title="Fahrer-Portal">
      <p>
        Verifizierte Teilnehmende können ihren Status und ihre Unterlagen
        einsehen. Änderungsrechte legst du für jedes Feld unter Einstellungen →
        Nennformular fest.
      </p>
      <a
        href={`/events/${encodeURIComponent(slug)}/my-entry`}
        target="_blank"
        rel="noreferrer"
      >
        Meine Nennung öffnen
      </a>
    </AppSection>
  );
}

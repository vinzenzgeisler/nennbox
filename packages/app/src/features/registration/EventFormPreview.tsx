import { Registration } from './Registration.js';
import { detectAuthLocale } from '../signin/signin-copy.js';

/** Mounted only after the admin session has been restored; the API reauthorizes. */
export function EventFormPreview() {
  const match = window.location.pathname.match(
    /^\/app\/events\/([^/]+)\/settings\/form\/preview\/?$/,
  );
  if (!match) return null;
  return (
    <main className="shell registration-shell">
      <Registration
        organizationId=""
        eventSlug={decodeURIComponent(match[1]!)}
        defaultLocale={detectAuthLocale()}
        preview
      />
    </main>
  );
}

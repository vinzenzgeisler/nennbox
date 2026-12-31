import { AppButton, ErrorPage } from '@nennbox/ui';
import { detectAuthLocale } from '../signin/signin-copy.js';
export function AdminRouteStatus({
  code,
}: {
  code: '403' | '404' | '500' | null;
}) {
  const en = detectAuthLocale() === 'en';
  if (!code)
    return (
      <main className="shell" aria-busy="true">
        <p role="status">{en ? 'Loading…' : 'Wird geladen…'}</p>
      </main>
    );
  return (
    <main className="shell">
      <AdminRouteError code={code} />
    </main>
  );
}
/** The calm error page, also used inside the shell for areas a member may not see. */
export function AdminRouteError({ code }: { code: '403' | '404' | '500' }) {
  const en = detectAuthLocale() === 'en';
  return (
    <ErrorPage
      code={code}
      headingLevel={1}
      title={
        code === '403'
          ? en
            ? 'Access denied'
            : 'Kein Zugriff'
          : code === '404'
            ? en
              ? 'Page not found'
              : 'Seite nicht gefunden'
            : en
              ? 'Something went wrong'
              : 'Das hat nicht geklappt'
      }
      description={
        en
          ? 'This view is unavailable. The link does not grant access.'
          : 'Diese Ansicht ist nicht verfügbar. Der Link erteilt keine Zugriffsrechte.'
      }
      action={
        <AppButton onClick={() => window.location.assign('/app')}>
          {en ? 'Back to entries' : 'Zu den Nennungen'}
        </AppButton>
      }
    />
  );
}

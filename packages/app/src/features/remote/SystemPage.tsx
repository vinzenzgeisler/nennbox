import { passengerBrandStyle } from '../passenger/passengerBrand.js';
import { Button, ErrorPage, ParticipantShell, Wordmark } from '@nennbox/ui';

export function SystemPage({
  code,
  organizationName,
}: {
  code: '404' | '500';
  organizationName?: string;
}) {
  const missing = code === '404';
  return (
    <div style={passengerBrandStyle}>
      <ParticipantShell
        brand={organizationName ?? <Wordmark />}
        tools={null}
        tabs={[]}
        activeTab=""
      >
        <ErrorPage
          code={code}
          headingLevel={1}
          title={missing ? 'Seite nicht gefunden' : 'Das hat nicht geklappt'}
          description={
            missing
              ? 'Diese Seite existiert nicht oder der Link ist nicht vollständig.'
              : 'Ein technischer Fehler ist aufgetreten. Bitte versuche es erneut. Bestehende Daten wurden dadurch nicht gelöscht.'
          }
          action={
            missing ? (
              <a href="/">Zur Übersicht</a>
            ) : (
              <Button onClick={() => window.location.reload()}>
                Erneut versuchen
              </Button>
            )
          }
        />
      </ParticipantShell>
    </div>
  );
}

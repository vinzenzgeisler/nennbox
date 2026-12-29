import { passengerBrandStyle } from '../passenger/passengerBrand.js';
import {
  Button,
  ButtonLink,
  ErrorPage,
  ParticipantShell,
  Wordmark,
} from '@nennbox/ui';

export function SystemPage({ code }: { code: '404' | '500' }) {
  const missing = code === '404';
  return (
    <div style={passengerBrandStyle}>
      <ParticipantShell
        brand={<Wordmark variant="on-green" />}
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
              <ButtonLink href="/">Zur Übersicht</ButtonLink>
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

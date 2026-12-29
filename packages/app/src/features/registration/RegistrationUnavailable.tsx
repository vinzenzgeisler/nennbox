import {
  Button,
  ErrorPage,
  RegistrationShell,
  Skeleton,
  Wordmark,
} from '@nennbox/ui';
import { passengerBrandStyle } from '../passenger/passengerBrand.js';

export function RegistrationUnavailable({
  locale,
  loading,
  missing,
  onRetry,
}: {
  locale: 'de' | 'en';
  loading: boolean;
  missing: boolean;
  onRetry: () => void;
}) {
  const de = locale === 'de';
  return (
    <RegistrationShell
      brand={<Wordmark variant="on-green" />}
      title={de ? 'Nennformular' : 'Entry form'}
      steps={[]}
      currentStep=""
      surface
      className="nb-public-form"
      style={passengerBrandStyle}
    >
      {loading ? (
        <Skeleton
          label={
            de
              ? 'Anmeldeformular wird geladen …'
              : 'Loading registration form …'
          }
          layout="form"
        />
      ) : (
        <ErrorPage
          headingLevel={1}
          title={de ? 'Formular nicht verfügbar' : 'Form unavailable'}
          description={
            missing
              ? de
                ? 'Für diesen Link ist kein Nennformular verfügbar. Bitte prüfe den Link oder wende dich an das Nennbüro.'
                : 'No entry form is available at this link. Check the link or contact the registration office.'
              : de
                ? 'Das Formular konnte nicht geladen werden. Bitte prüfe deine Verbindung und versuche es erneut. Deine Nennung wurde nicht abgesendet.'
                : 'The form could not be loaded. Check your connection and try again. Your entry has not been submitted.'
          }
          action={
            <Button onClick={onRetry}>
              {de ? 'Erneut versuchen' : 'Try again'}
            </Button>
          }
        />
      )}
    </RegistrationShell>
  );
}

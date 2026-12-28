import {
  Button,
  ParticipantCard,
  ParticipantHeading,
  ParticipantLanguage,
  Stack,
} from '@nennbox/ui';
import type { View } from './driverPortalTypes.js';
import { usePortalLocale } from './PortalLocale.js';
import { portalTranslations } from './portalTranslations.js';
import { LegalLinks } from '../legal/PublicLegalText.js';

export function DriverPortalSettings({
  view,
  working,
  onEmailChange,
  onUnlock,
  onLogout,
  onLogoutAll,
  onLocaleChange,
}: {
  view: View;
  working: boolean;
  onEmailChange?: (() => void) | undefined;
  onUnlock: () => void;
  onLogout: () => void;
  onLogoutAll: () => void;
  onLocaleChange?: ((locale: 'de' | 'en') => void) | undefined;
}) {
  const { locale } = usePortalLocale();
  const de = locale === 'de';
  const t = portalTranslations[locale];
  return (
    <Stack gap={6}>
      <ParticipantHeading
        eyebrow={de ? 'Dein Teilnehmerbereich' : 'Your participant area'}
        title={de ? 'Einstellungen' : 'Settings'}
        description={
          de
            ? 'Deine E-Mail-Adresse, angemeldete Geräte und geschützte Angaben.'
            : 'Your email address, signed-in devices and protected details.'
        }
      />
      <ParticipantCard title={de ? 'E-Mail-Adresse' : 'Email address'}>
        <p>
          {de
            ? 'Dein persönlicher Zugangslink kommt per E-Mail. Eine neue Adresse bestätigst du mit einem Code.'
            : 'Your personal access link arrives by email. A new address must be confirmed with a code.'}
        </p>
        {onEmailChange && view.eventStatus !== 'archived' && (
          <Button
            variant="secondary"
            disabled={working}
            onClick={onEmailChange}
          >
            {de ? 'E-Mail-Adresse ändern' : 'Change email address'}
          </Button>
        )}
      </ParticipantCard>
      {onLocaleChange && (
        <ParticipantCard title={de ? 'Sprache' : 'Language'}>
          <ParticipantLanguage
            value={locale}
            label={de ? 'Sprache' : 'Language'}
            options={[
              { value: 'de', label: 'Deutsch' },
              { value: 'en', label: 'English' },
            ]}
            onChange={(value) => onLocaleChange(value === 'en' ? 'en' : 'de')}
          />
        </ParticipantCard>
      )}
      <ParticipantCard title={de ? 'Angemeldete Geräte' : 'Signed-in devices'}>
        <p>
          {de
            ? 'Du kannst deinen Teilnehmerzugang auf allen Geräten beenden. Für einen neuen Zugang brauchst du wieder einen persönlichen Link.'
            : 'You can end participant access on every device. A new personal link is needed to sign in again.'}
        </p>
        <Button variant="secondary" disabled={working} onClick={onLogoutAll}>
          {t.logoutAll}
        </Button>
      </ParticipantCard>
      <ParticipantCard title={de ? 'Geschützte Angaben' : 'Protected details'}>
        <p>
          {de
            ? 'Für sensible Angaben bestätigst du deinen Zugang mit einer kurzen Sicherheitsabfrage. Wie lange die Bestätigung gilt, legt der Veranstalter fest.'
            : 'Confirm your access with a short security check to see sensitive details. The organiser sets how long confirmation is valid.'}
        </p>
        {view.stepUpLocked && view.eventStatus !== 'archived' ? (
          <Button variant="secondary" disabled={working} onClick={onUnlock}>
            {t.stepUpUnlock}
          </Button>
        ) : (
          <p>
            {de
              ? 'Dein aktueller Zugangsstatus wird vom Server geprüft.'
              : 'Your current access status is verified by the server.'}
          </p>
        )}
      </ParticipantCard>
      <ParticipantCard
        title={de ? 'Datenschutz und Zugang' : 'Privacy and access'}
      >
        <p>{t.privacyHint}</p>
        <LegalLinks locale={locale} />
        <Button variant="text" disabled={working} onClick={onLogout}>
          {t.logout}
        </Button>
      </ParticipantCard>
    </Stack>
  );
}

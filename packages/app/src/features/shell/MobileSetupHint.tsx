import { useState } from 'react';
import {
  AppNotice,
  AppButton,
  AppTextInput,
  SetupDeviceHint,
} from '@nennbox/ui';
import { adminFetch, signOut } from '../../auth.js';
import './mobile-setup-hint.css';

export function MobileSetupHint({
  admin,
  onCancel,
  authenticated = true,
}: {
  admin: boolean;
  authenticated?: boolean;
  onCancel?: (() => void) | undefined;
}) {
  const [notice, setNotice] = useState('');
  const [sent, setSent] = useState(false);
  const [success, setSuccess] = useState(false);
  const [busy, setBusy] = useState(false);
  const appUrl = new URL('/app', window.location.origin).href;
  async function send() {
    setBusy(true);
    try {
      const response = await adminFetch('/admin/setup-link', {
        method: 'POST',
      });
      setSuccess(response.ok);
      if (response.ok) setSent(true);
      setNotice(
        response.ok
          ? 'Der Link wurde an deine E-Mail-Adresse gesendet.'
          : response.status === 429
            ? 'Bitte warte einen Moment, bevor du den Link erneut sendest.'
            : 'Der Link konnte nicht gesendet werden. Bitte kopiere die Adresse.',
      );
    } catch {
      setSuccess(false);
      setNotice(
        'Der Link konnte nicht gesendet werden. Bitte kopiere die Adresse.',
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <main className="nb-admin-workspace nb-mobile-setup-hint" data-compact>
      <SetupDeviceHint
        title={
          admin
            ? 'Am Computer einrichten'
            : 'Dein Verein richtet NENNBOX gerade ein.'
        }
      >
        <p>
          Die Einrichtung ist für größere Bildschirme gedacht. Öffne NENNBOX am
          Computer, um Verein und Veranstaltung einzurichten.
        </p>
        <p>
          Am Handy kannst du danach Nennungen, Zahlungen und Fragen bearbeiten.
        </p>
        {admin && authenticated && (
          <>
            <AppTextInput
              label="Adresse der App"
              id="setup-app-url"
              readOnly
              value={appUrl}
              onFocus={(event) => event.target.select()}
            />
            <AppButton
              tone="secondary"
              onClick={() => {
                void navigator.clipboard
                  .writeText(appUrl)
                  .then(() => {
                    setSuccess(true);
                    setNotice('Adresse kopiert.');
                  })
                  .catch(() => {
                    setSuccess(false);
                    setNotice('Bitte markiere und kopiere die Adresse.');
                  });
              }}
            >
              Adresse kopieren
            </AppButton>
            {notice && (
              <AppNotice tone={success ? 'success' : 'warning'}>
                {notice}
              </AppNotice>
            )}
            <AppButton
              tone={sent ? 'secondary' : 'primary'}
              disabled={busy}
              onClick={() => void send()}
            >
              {sent ? 'Erneut senden' : 'Link an meine E-Mail senden'}
            </AppButton>
          </>
        )}
        {onCancel && (
          <AppButton tone="secondary" onClick={onCancel}>
            Zurück zur Veranstaltung
          </AppButton>
        )}
        {authenticated && (
          <AppButton tone="ghost" onClick={() => void signOut()}>
            Abmelden
          </AppButton>
        )}
      </SetupDeviceHint>
    </main>
  );
}

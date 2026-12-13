import { useState } from 'react';
import { AppNotice, Button, TextInput } from '@nennbox/ui';
import { adminFetch, signOut } from '../../auth.js';
import './mobile-setup-hint.css';

export function MobileSetupHint({
  admin,
  onCancel,
}: {
  admin: boolean;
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
      <h1>
        {admin
          ? 'Am Computer einrichten'
          : 'Dein Verein richtet NENNBOX gerade ein.'}
      </h1>
      {admin && (
        <>
          <p>
            Die Einrichtung deines Vereins und der ersten Veranstaltung machst
            du am Computer. Danach kannst du hier alles verwalten.
          </p>
          <TextInput
            label="Adresse der App"
            id="setup-app-url"
            readOnly
            value={appUrl}
            onFocus={(event) => event.target.select()}
          />
          <Button
            variant="secondary"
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
          </Button>
          {notice && (
            <AppNotice tone={success ? 'success' : 'warning'}>
              {notice}
            </AppNotice>
          )}
          <Button
            size={48}
            variant={sent ? 'secondary' : 'primary'}
            disabled={busy}
            onClick={() => void send()}
          >
            {sent ? 'Erneut senden' : 'Link an meine E-Mail senden'}
          </Button>
        </>
      )}
      {onCancel && (
        <Button variant="secondary" onClick={onCancel}>
          Zurück zur Veranstaltung
        </Button>
      )}
      <Button variant="text" onClick={() => void signOut()}>
        Abmelden
      </Button>
    </main>
  );
}

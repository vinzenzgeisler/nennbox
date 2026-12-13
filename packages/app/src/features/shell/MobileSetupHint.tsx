import { useState } from 'react';
import { Button, TextInput } from '@nennbox/ui';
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
  const [busy, setBusy] = useState(false);
  const appUrl = new URL('/app', window.location.origin).href;
  async function send() {
    setBusy(true);
    try {
      const response = await adminFetch('/admin/setup-link', {
        method: 'POST',
      });
      setNotice(
        response.ok
          ? 'Der Link wurde an deine E-Mail-Adresse gesendet.'
          : response.status === 429
            ? 'Bitte warte einen Moment, bevor du den Link erneut sendest.'
            : 'Der Link konnte nicht gesendet werden. Bitte kopiere die Adresse.',
      );
    } catch {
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
            variant="text"
            onClick={() => {
              void navigator.clipboard
                .writeText(appUrl)
                .then(() => setNotice('Adresse kopiert.'))
                .catch(() =>
                  setNotice('Bitte markiere und kopiere die Adresse.'),
                );
            }}
          >
            Adresse kopieren
          </Button>
          <Button disabled={busy} onClick={() => void send()}>
            Link an meine E-Mail senden
          </Button>
        </>
      )}
      <p role="status">{notice}</p>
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

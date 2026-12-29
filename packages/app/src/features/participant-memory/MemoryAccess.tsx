import { useState } from 'react';
import { Button, Field, ParticipantCard, Stack } from '@nennbox/ui';
import { memoryJson } from './memoryApi.js';

/** The same UI and response for unknown, shared and eligible addresses. */
export function MemoryAccess({ locale }: { locale: 'de' | 'en' }) {
  const de = locale === 'de';
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  return (
    <ParticipantCard
      title={de ? 'Für nächstes Mal merken' : 'Remember for next time'}
    >
      <Stack gap={4}>
        <p>
          {de
            ? 'Freiwillig und nur für diesen Verein: eigene Fahrerdaten, Fahrzeuge und gültige Unterlagen für spätere Nennungen. Keine Gesundheitsdaten und keine Angaben anderer Personen.'
            : 'Optional and only for this club: your own driver details, vehicles and valid documents for later entries. No health data or other people’s details.'}
        </p>
        <p>
          {de
            ? 'Das Gedächtnis hat einen eigenen Zweck und benötigt deine eigene Einwilligung. Dein Teilnehmerzugang erteilt diese nicht.'
            : 'Memory has a separate purpose and requires your own consent. Participant access does not give that consent.'}
        </p>
        {sent ? (
          <p role="status">
            {de
              ? 'Wenn ein Zugang möglich ist, erhältst du eine E-Mail. Die Antwort ist für alle Adressen gleich. Bestehende Nennungen bleiben unverändert.'
              : 'If access is available, you will receive an email. The response is the same for every address. Existing entries are unchanged.'}
          </p>
        ) : (
          <form
            onSubmit={(event) => {
              event.preventDefault();
              if (busy) return;
              setBusy(true);
              setError(false);
              void memoryJson('/request', { email, locale })
                .then(() => setSent(true))
                .catch(() => setError(true))
                .finally(() => setBusy(false));
            }}
          >
            <Stack gap={4}>
              <Field
                label={
                  de ? 'Deine eigene E-Mail-Adresse' : 'Your own email address'
                }
                type="email"
                autoComplete="email"
                required
                maxLength={320}
                value={email}
                onChange={(event) => setEmail(event.target.value)}
              />
              {error && (
                <p role="alert">
                  {de
                    ? 'Der Link konnte gerade nicht angefordert werden. Bitte versuche es später erneut.'
                    : 'Could not request the link. Please try again later.'}
                </p>
              )}
              <Button type="submit" disabled={busy}>
                {de
                  ? 'Persönlichen Gedächtnis-Link anfordern'
                  : 'Request personal memory link'}
              </Button>
            </Stack>
          </form>
        )}
      </Stack>
    </ParticipantCard>
  );
}

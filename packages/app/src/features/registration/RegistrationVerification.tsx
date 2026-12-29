import { useEffect, useRef, useState } from 'react';
import { Button, ParticipantCard, Stack } from '@nennbox/ui';

export function RegistrationVerification({
  locale: localeValue,
  memoryEventSlug,
}: {
  locale: string;
  memoryEventSlug?: string | undefined;
}) {
  const locale = localeValue.toLowerCase().startsWith('de') ? 'de' : 'en';
  const token = new URLSearchParams(location.search).get('token');
  const attemptedToken = useRef<string | null>(null);
  const [verified, setVerified] = useState(false);
  const [message, setMessage] = useState(() =>
    token
      ? locale === 'de'
        ? 'E-Mail wird überprüft …'
        : 'Verifying email …'
      : locale === 'de'
        ? 'Der Bestätigungslink ist ungültig oder abgelaufen.'
        : 'This verification link is invalid or expired.',
  );
  useEffect(() => {
    if (!token || attemptedToken.current === token) return;
    attemptedToken.current = token;
    fetch('/public/registration/verify', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ token }),
    })
      .then((response) => response.json())
      .then((result: { verified?: boolean }) => {
        setVerified(result.verified === true);
        setMessage(
          result.verified
            ? locale === 'de'
              ? 'E-Mail bestätigt. Die Nennung ist verifiziert.'
              : 'Email verified. Your registration is verified.'
            : locale === 'de'
              ? 'Der Bestätigungslink ist ungültig oder abgelaufen.'
              : 'This verification link is invalid or expired.',
        );
      })
      .catch(() =>
        setMessage(
          locale === 'de'
            ? 'Verifikation momentan nicht möglich.'
            : 'Verification is temporarily unavailable.',
        ),
      );
  }, [locale, token]);
  return (
    <section aria-labelledby="verify-title">
      <h2 id="verify-title">
        {locale === 'de' ? 'E-Mail-Verifikation' : 'Email verification'}
      </h2>
      <p role="status" aria-live="polite">
        {message}
      </p>
      {verified && (
        <ParticipantCard
          title={
            locale === 'de'
              ? 'Eigene Angaben für spätere Nennungen'
              : 'Your details for later entries'
          }
        >
          <Stack gap={4}>
            <p>
              {locale === 'de'
                ? 'Das Teilnehmer-Gedächtnis ist freiwillig, gilt nur für diesen Verein und benötigt deine eigene Einwilligung. Es speichert keine Gesundheitsdaten und keine Angaben anderer Personen. Ob Angaben übernommen werden können, prüfst du über deinen eigenen bestätigten Gedächtnis-Zugang.'
                : 'Participant memory is optional, applies only to this club and requires your own consent. It stores no health data or other people’s details. Check reusable details through your own verified memory access.'}
            </p>
            <Button
              onClick={() =>
                location.assign(
                  `/participant-memory${memoryEventSlug ? `?event=${encodeURIComponent(memoryEventSlug)}` : ''}`,
                )
              }
            >
              {locale === 'de'
                ? 'Gedächtnis öffnen und Angaben prüfen'
                : 'Open memory and review details'}
            </Button>
          </Stack>
        </ParticipantCard>
      )}
    </section>
  );
}

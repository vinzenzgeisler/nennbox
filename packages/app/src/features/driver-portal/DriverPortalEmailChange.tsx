import { useState } from 'react';
import './driver-portal-dialog.css';
import { Banner, Button, Dialog, Field } from '@nennbox/ui';
import { HttpError, json, portalUrl } from './useDriverPortalAccess.js';
import { usePortalLocale } from './PortalLocale.js';

const copy = {
  de: {
    title: 'E-Mail-Adresse ändern',
    email: 'Neue E-Mail-Adresse',
    hint: 'Wir schicken einen Bestätigungscode an die neue Adresse. Erst nach der Bestätigung werden alle bisherigen Links und Geräte abgemeldet. Die alte Adresse wird informiert.',
    send: 'Code an neue Adresse schicken',
    code: '6-stelliger Code',
    sent: 'Prüfe das Postfach der neuen Adresse. Der Code gilt zehn Minuten.',
    confirm: 'Adresse bestätigen',
    attempts: (left: number) =>
      `Noch höchstens ${left} Versuche. Danach fordere einen neuen Code an.`,
    close: 'Abbrechen',
    error:
      'Das hat nicht geklappt. Prüfe Adresse und Code oder versuche es später erneut.',
  },
  en: {
    title: 'Change email address',
    email: 'New email address',
    hint: 'We will send a confirmation code to the new address. Only after confirmation will all previous links and devices be signed out. The old address will be notified.',
    send: 'Send code to new address',
    code: '6-digit code',
    sent: 'Check the new inbox. The code is valid for ten minutes.',
    confirm: 'Confirm address',
    attempts: (left: number) =>
      `At most ${left} attempts left. Then request a new code.`,
    close: 'Cancel',
    error: 'This did not work. Check the address and code or try again later.',
  },
};

export function DriverPortalEmailChange({
  onClose,
  onChanged,
  onStepUp,
}: {
  onClose: () => void;
  onChanged: () => void;
  onStepUp: () => void;
}) {
  const { locale } = usePortalLocale();
  const t = copy[locale];
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [sent, setSent] = useState(false);
  const [attemptsLeft, setAttemptsLeft] = useState(5);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const submit = async () => {
    if (busy || (sent && attemptsLeft === 0)) return;
    setBusy(true);
    setError(false);
    try {
      if (!sent) {
        await json(`${portalUrl}/email-change/request`, 'POST', {
          email,
          locale,
        });
        setSent(true);
      } else {
        const result = await json(`${portalUrl}/email-change/confirm`, 'POST', {
          code,
        });
        if (result.confirmed) onChanged();
        else {
          setAttemptsLeft((left) => Math.max(0, left - 1));
          setError(true);
        }
      }
    } catch (failure) {
      if (failure instanceof HttpError && failure.status === 403) {
        onClose();
        onStepUp();
      } else setError(true);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Dialog
      open
      title={t.title}
      closeLabel={t.close}
      onClose={onClose}
      actions={
        <>
          <Button variant="secondary" disabled={busy} onClick={onClose}>
            {t.close}
          </Button>
          <Button
            variant="primary"
            className="driver-portal-dialog-primary"
            disabled={
              busy ||
              (sent
                ? attemptsLeft === 0 || !/^\d{6}$/.test(code)
                : !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
            }
            onClick={() => void submit()}
          >
            {sent ? t.confirm : t.send}
          </Button>
        </>
      }
    >
      <form
        onSubmit={(event) => {
          event.preventDefault();
          void submit();
        }}
      >
        {error ? (
          <Banner tone="error">
            {t.error}
            {sent && ` ${t.attempts(attemptsLeft)}`}
          </Banner>
        ) : (
          !sent && <p>{t.hint}</p>
        )}
        {sent ? (
          <>
            {!error && <Banner tone="success">{t.sent}</Banner>}
            <Field
              label={t.code}
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={6}
              value={code}
              onChange={(event) =>
                setCode(event.target.value.replace(/\D/g, '').slice(0, 6))
              }
            />
          </>
        ) : (
          <Field
            label={t.email}
            type="email"
            autoComplete="email"
            maxLength={254}
            value={email}
            onChange={(event) => setEmail(event.target.value)}
          />
        )}
      </form>
    </Dialog>
  );
}

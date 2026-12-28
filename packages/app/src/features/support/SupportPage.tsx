import { useContext, useEffect, useRef, useState } from 'react';
import { SupportConfigSchema, SupportRequestSchema } from '@nennbox/contracts';
import {
  AppActions,
  AppButton,
  AppNotice,
  AppSection,
  AppTextarea,
  AppTextInput,
} from '@nennbox/ui';
import { adminFetch } from '../../auth.js';
import { RuntimeHelp } from '../shell/RuntimeCapabilities.js';

/** Standalone signed-in support form; the shell owns its route and navigation. */
export function SupportPage() {
  const { deploymentMode } = useContext(RuntimeHelp);
  const [enabled, setEnabled] = useState<boolean | null>(null);
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState('');
  const submitting = useRef(false);
  useEffect(() => {
    if (deploymentMode !== 'cloud') return;
    let active = true;
    void adminFetch('/admin/support/config', { cache: 'no-store' })
      .then(async (response) => {
        if (!response.ok) throw new Error();
        const config = SupportConfigSchema.parse(await response.json());
        if (active) setEnabled(config.enabled);
      })
      .catch(() => {
        if (active)
          setError(
            'Support konnte nicht geladen werden. Bitte lade die Seite erneut.',
          );
      });
    return () => {
      active = false;
    };
  }, [deploymentMode]);
  const submit = async () => {
    if (deploymentMode !== 'cloud' || !enabled || submitting.current) return;
    setError('');
    setSent(false);
    const input = SupportRequestSchema.safeParse({ subject, message });
    if (!input.success) {
      setError(
        'Bitte gib einen Betreff (maximal 200 Zeichen, ohne Zeilenumbruch) und eine Nachricht (maximal 10.000 Zeichen) ein.',
      );
      return;
    }
    submitting.current = true;
    setBusy(true);
    try {
      const response = await adminFetch('/admin/support/requests', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(input.data),
      });
      if (response.status === 429) {
        setError(
          'Zu viele Anfragen. Bitte warte eine Minute und versuche es erneut.',
        );
        return;
      }
      if (response.status !== 202) throw new Error();
      setSubject('');
      setMessage('');
      setSent(true);
    } catch {
      setError(
        'Die Anfrage konnte nicht gesendet werden. Dein Entwurf bleibt erhalten. Bitte versuche es erneut.',
      );
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  };
  if (deploymentMode !== 'cloud') return null;
  return (
    <section aria-label="Support">
      <AppSection
        title="Support"
        description="Beschreibe dein Anliegen. Die Antwort erhältst du per E-Mail an die Adresse deines angemeldeten Kontos."
      >
        {error && <AppNotice tone="error">{error}</AppNotice>}
        {sent && (
          <AppNotice>
            Deine Anfrage wurde zum Versand vorgemerkt. Wir antworten dir per
            E-Mail.
          </AppNotice>
        )}
        {enabled === null && !error && (
          <p role="status">Support wird geladen …</p>
        )}
        {enabled === false && (
          <AppNotice>
            Support ist für diese Installation nicht eingerichtet.
          </AppNotice>
        )}
        {enabled && (
          <form
            onSubmit={(event) => {
              event.preventDefault();
              void submit();
            }}
          >
            <p>
              Bitte sende keine Passwörter, Zugangscodes oder Zahlungsdaten.
            </p>
            <AppTextInput
              label="Betreff"
              value={subject}
              maxLength={200}
              required
              disabled={busy}
              onChange={(event) => {
                setSubject(event.target.value);
                setSent(false);
              }}
            />
            <AppTextarea
              label="Nachricht"
              value={message}
              maxLength={10000}
              rows={8}
              required
              disabled={busy}
              onChange={(event) => {
                setMessage(event.target.value);
                setSent(false);
              }}
            />
            <AppActions>
              <AppButton type="submit" disabled={busy}>
                {busy ? 'Wird gesendet …' : 'Anfrage senden'}
              </AppButton>
            </AppActions>
          </form>
        )}
      </AppSection>
      <AppSection
        title="NENNBOX als App installieren"
        description="Verwaltung und Teilnehmerbereich lassen sich auf dem Handy wie eine App nutzen. Es wird nichts aus dem Konto auf dem Gerät gespeichert."
      >
        <ul>
          <li>
            <strong>iPhone und iPad (Safari):</strong> unten auf „Teilen“
            tippen, dann „Zum Home-Bildschirm“ und „Hinzufügen“.
          </li>
          <li>
            <strong>Android (Chrome):</strong> Menü (⋮) öffnen und „App
            installieren“ oder „Zum Startbildschirm hinzufügen“ wählen.
          </li>
          <li>
            <strong>Computer (Chrome, Edge):</strong> in der Adressleiste auf
            das Installieren-Symbol klicken.
          </li>
        </ul>
      </AppSection>
    </section>
  );
}

import { useEffect, useState } from 'react';
import { AppButton, AppTextInput, AppNotice } from '@nennbox/ui';
import type { AuthLocale } from '../../auth.js';
import {
  confirmStepUpPasskey,
  redeemStepUpEmail,
  requestStepUpEmail,
} from './step-up.js';

const copy = {
  de: {
    title: 'Identität bestätigen',
    hint: 'Bestätige diese Sitzung, um fortzufahren. Du bleibst angemeldet.',
    request: 'Code per E-Mail senden',
    resend: 'Code erneut senden',
    sent: 'Code gesendet. Prüfe dein E-Mail-Postfach.',
    code: 'E-Mail-Code',
    confirm: 'Bestätigen und fortfahren',
    passkey: 'Mit vorhandenem Passkey bestätigen',
    cancel: 'Abbrechen',
    error:
      'Bestätigung fehlgeschlagen. Prüfe den Code oder versuche es erneut.',
    busy: 'Wird bestätigt…',
  },
  en: {
    title: 'Confirm your identity',
    hint: 'Confirm this session to continue. You stay signed in.',
    request: 'Send email code',
    resend: 'Resend code',
    sent: 'Code sent. Check your email inbox.',
    code: 'Email code',
    confirm: 'Confirm and continue',
    passkey: 'Confirm with an existing passkey',
    cancel: 'Cancel',
    error: 'Confirmation failed. Check the code or try again.',
    busy: 'Confirming…',
  },
};

/** Reusable for any protected action; the caller resumes its own interrupted task. */
export function InlineStepUp({
  locale = 'de',
  passkeyAvailable = false,
  onVerified,
  onCancel,
}: {
  locale?: AuthLocale;
  passkeyAvailable?: boolean;
  onVerified(): void | Promise<void>;
  onCancel(): void;
}) {
  const text = copy[locale];
  const [code, setCode] = useState('');
  const [sent, setSent] = useState(false);
  const [cooldown, setCooldown] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  useEffect(() => {
    if (!cooldown) return;
    const timer = setTimeout(() => setCooldown(false), 60_000);
    return () => clearTimeout(timer);
  }, [cooldown]);
  const run = async (proof: () => Promise<void>, resume: boolean) => {
    if (busy) return;
    setBusy(true);
    setError(false);
    try {
      await proof();
      if (resume) await onVerified();
      else {
        setSent(true);
        setCooldown(true);
      }
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  };
  return (
    <section className="nb-security-section" aria-label={text.title}>
      <h3 className="nb-security-label">{text.title}</h3>
      <p className="nb-security-hint">{text.hint}</p>
      {error && <p role="alert">{text.error}</p>}
      {sent && <AppNotice tone="success">{text.sent}</AppNotice>}
      <div className="nb-security-actions">
        <AppButton
          tone="secondary"
          disabled={busy || cooldown}
          onClick={() => void run(() => requestStepUpEmail(locale), false)}
        >
          {sent ? text.resend : text.request}
        </AppButton>
        {passkeyAvailable && (
          <AppButton
            tone="secondary"
            disabled={busy}
            onClick={() => void run(confirmStepUpPasskey, true)}
          >
            {text.passkey}
          </AppButton>
        )}
      </div>
      {sent && (
        <form
          className="nb-security-add"
          onSubmit={(event) => {
            event.preventDefault();
            if (/^[0-9]{6}$/.test(code))
              void run(() => redeemStepUpEmail(code), true);
          }}
        >
          <AppTextInput
            label={text.code}
            value={code}
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={6}
            disabled={busy}
            onChange={(event) => setCode(event.target.value)}
          />
          <AppButton
            type="submit"
            tone="primary"
            disabled={busy || !/^[0-9]{6}$/.test(code)}
          >
            {busy ? text.busy : text.confirm}
          </AppButton>
        </form>
      )}
      <AppButton tone="ghost" disabled={busy} onClick={onCancel}>
        {text.cancel}
      </AppButton>
    </section>
  );
}

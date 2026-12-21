import { useEffect, useRef, useState, type FormEvent } from 'react';
import { AppButton, AppNotice, AppTextInput } from '@nennbox/ui';
import type { AuthLocale } from '../../auth.js';
import {
  PasswordRequestError,
  passwordConfigured,
  passwordLengthValid,
  setPassword,
} from '../../passwords.js';
import { passwordCopy } from './password-copy.js';
import { InlineStepUp } from './InlineStepUp.js';

/** A successful step-up enables an explicit retry; never replay a password silently. */
export function PasswordSettings({
  locale = 'de',
  onReauthenticationRequired,
  onSaved,
  passkeyAvailable = false,
}: {
  locale?: AuthLocale;
  onReauthenticationRequired?: () => Promise<boolean>;
  onSaved?: () => void;
  passkeyAvailable?: boolean;
}) {
  const copy = passwordCopy[locale];
  const [configured, setConfigured] = useState<boolean>();
  const [attempt, setAttempt] = useState(0);
  const [password, setValue] = useState('');
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const [saved, setSaved] = useState(false);
  const [reauthenticate, setReauthenticate] = useState(false);
  const submitting = useRef(false);

  useEffect(() => {
    let active = true;
    void passwordConfigured()
      .then((value) => {
        if (active) {
          setConfigured(value);
          setError(undefined);
        }
      })
      .catch(() => {
        if (active) setError(copy.unavailable);
      });
    return () => {
      active = false;
    };
  }, [attempt, copy.unavailable]);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (submitting.current || configured === undefined || reauthenticate)
      return;
    setSaved(false);
    if (!passwordLengthValid(password)) return setError(copy.weak);
    if (password !== confirm) return setError(copy.mismatch);
    submitting.current = true;
    setBusy(true);
    setError(undefined);
    setReauthenticate(false);
    try {
      await setPassword(password);
      setConfigured(true);
      setValue('');
      setConfirm('');
      setSaved(true);
      onSaved?.();
    } catch (cause) {
      if (
        cause instanceof PasswordRequestError &&
        cause.status === 'reauthentication_required'
      ) {
        setValue('');
        setConfirm('');
        setReauthenticate(true);
      } else
        setError(
          cause instanceof PasswordRequestError &&
            cause.status === 'weak_password'
            ? copy.weak
            : copy.unavailable,
        );
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  }
  async function verify() {
    if (!onReauthenticationRequired || submitting.current) return;
    submitting.current = true;
    setBusy(true);
    setError(undefined);
    try {
      if (await onReauthenticationRequired()) setReauthenticate(false);
    } catch {
      setError(copy.unavailable);
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  }

  return (
    <section className="nb-security-section" aria-label={copy.title}>
      <h3 className="nb-security-label">{copy.title}</h3>
      <p className="nb-security-hint">{copy.settingsHint}</p>
      {error && <p role="alert">{error}</p>}
      {configured === undefined ? (
        error ? (
          <AppButton
            tone="ghost"
            onClick={() => setAttempt((value) => value + 1)}
          >
            {copy.retry}
          </AppButton>
        ) : (
          <p role="status">{copy.loading}</p>
        )
      ) : (
        <>
          <p className="nb-security-hint">
            {configured ? copy.configured : copy.notConfigured}
          </p>
          {saved && <AppNotice tone="success">{copy.saved}</AppNotice>}
          {reauthenticate && !onReauthenticationRequired && (
            <InlineStepUp
              locale={locale}
              passkeyAvailable={passkeyAvailable}
              onVerified={() => setReauthenticate(false)}
              onCancel={() => setReauthenticate(false)}
            />
          )}
          {reauthenticate && onReauthenticationRequired && (
            <AppNotice tone="warning">
              {copy.reauthenticate}
              <AppButton
                tone="ghost"
                disabled={busy}
                onClick={() => void verify()}
              >
                {copy.verify}
              </AppButton>
            </AppNotice>
          )}
          <form
            className="nb-security-add"
            noValidate
            onSubmit={(event) => void submit(event)}
          >
            <AppTextInput
              label={copy.newPassword}
              hint={copy.hint}
              name="password"
              type="password"
              autoComplete="new-password"
              required
              minLength={15}
              maxLength={1024}
              value={password}
              disabled={busy}
              onChange={(event) => setValue(event.target.value)}
            />
            <AppTextInput
              label={copy.confirm}
              name="confirm"
              type="password"
              autoComplete="new-password"
              required
              value={confirm}
              disabled={busy}
              onChange={(event) => setConfirm(event.target.value)}
            />
            <div className="nb-security-actions">
              <AppButton
                type="submit"
                tone="secondary"
                disabled={busy || reauthenticate || !password || !confirm}
              >
                {busy ? copy.saving : configured ? copy.change : copy.set}
              </AppButton>
            </div>
          </form>
        </>
      )}
    </section>
  );
}

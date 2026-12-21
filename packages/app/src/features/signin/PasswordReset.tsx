import { useRef, useState, type FormEvent } from 'react';
import { Button, TextInput } from '@nennbox/ui';
import type { AuthLocale, EmailCodeAuth } from '../../auth.js';
import {
  PasswordRequestError,
  passwordLengthValid,
  resetPassword,
} from '../../passwords.js';
import { passwordCopy } from '../security/password-copy.js';
import { PreviewMailHint } from './PreviewMail.js';

export function PasswordReset({
  auth,
  locale,
  initialEmail,
  onBack,
  onAuthenticated,
}: {
  auth: EmailCodeAuth;
  locale: AuthLocale;
  initialEmail: string;
  onBack: () => void;
  onAuthenticated: (email: string) => void;
}) {
  const copy = passwordCopy[locale];
  const [email, setEmail] = useState(initialEmail);
  const [step, setStep] = useState<'email' | 'code' | 'done'>('email');
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [ticket, setTicket] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const submitting = useRef(false);

  async function run(task: () => Promise<void>) {
    if (submitting.current) return;
    submitting.current = true;
    setBusy(true);
    setError(undefined);
    try {
      await task();
    } catch (cause) {
      setError(
        cause instanceof PasswordRequestError && cause.status === 'invalid_code'
          ? copy.invalidCode
          : cause instanceof PasswordRequestError &&
              cause.status === 'weak_password'
            ? copy.weak
            : copy.unavailable,
      );
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  }
  const send = () =>
    run(async () => {
      setTicket(undefined);
      const result = await auth.requestEmailCode(email.trim(), locale);
      setTicket(result || undefined);
      setCode('');
      setStep('code');
    });
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (step === 'email') {
      if (!event.currentTarget.checkValidity())
        return setError(copy.emailInvalid);
      void send();
      return;
    }
    if (!/^\d{6}$/.test(code)) return setError(copy.invalidCode);
    if (!passwordLengthValid(password)) return setError(copy.weak);
    if (password !== confirm) return setError(copy.mismatch);
    void run(async () => {
      await resetPassword(email.trim(), code, password);
      setPassword('');
      setConfirm('');
      setCode('');
      setTicket(undefined);
      setStep('done');
    });
  }
  if (step === 'done')
    return (
      <div className="nb-signin-form">
        <h1>{copy.resetTitle}</h1>
        <p role="status">{copy.resetDone}</p>
        <Button size={48} onClick={() => onAuthenticated(email.trim())}>
          {copy.continue}
        </Button>
      </div>
    );

  return (
    <form className="nb-signin-form" noValidate onSubmit={submit}>
      <Button
        type="button"
        variant="text"
        size={32}
        className="nb-signin-back"
        disabled={busy}
        onClick={onBack}
      >
        ‹ {copy.back}
      </Button>
      <h1>{copy.resetTitle}</h1>
      <p className="nb-signin-lead">{copy.resetHint}</p>
      {error && <p role="alert">{error}</p>}
      {step === 'email' ? (
        <TextInput
          label={copy.email}
          name="email"
          type="email"
          autoComplete="username"
          autoFocus
          required
          value={email}
          disabled={busy}
          onChange={(event) => setEmail(event.target.value)}
        />
      ) : (
        <>
          <p role="status">{copy.codeSent}</p>
          <TextInput
            label={copy.code}
            name="code"
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={6}
            autoFocus
            required
            value={code}
            disabled={busy}
            onChange={(event) =>
              setCode(event.target.value.replace(/\D/g, '').slice(0, 6))
            }
          />
          <PreviewMailHint ticket={ticket} disabled={busy} onCode={setCode} />
          <TextInput
            label={copy.newPassword}
            aria-label={copy.newPassword}
            hint={copy.hint}
            name="password"
            type="password"
            autoComplete="new-password"
            required
            minLength={15}
            maxLength={1024}
            value={password}
            disabled={busy}
            onChange={(event) => setPassword(event.target.value)}
          />
          <TextInput
            label={copy.confirm}
            name="confirm"
            type="password"
            autoComplete="new-password"
            required
            value={confirm}
            disabled={busy}
            onChange={(event) => setConfirm(event.target.value)}
          />
        </>
      )}
      <Button
        type="submit"
        size={48}
        disabled={
          busy ||
          (step === 'email'
            ? !email.trim()
            : code.length !== 6 || !password || !confirm)
        }
      >
        {step === 'email'
          ? busy
            ? copy.sending
            : copy.sendCode
          : busy
            ? copy.resetting
            : copy.reset}
      </Button>
      {step === 'code' && (
        <Button
          type="button"
          variant="text"
          size={32}
          disabled={busy}
          onClick={() => void send()}
        >
          {copy.resend}
        </Button>
      )}
    </form>
  );
}

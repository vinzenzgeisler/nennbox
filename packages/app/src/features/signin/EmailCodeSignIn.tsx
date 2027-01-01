import { usePasskeyCapability } from '../../usePasskeyCapability.js';
import { PreviewBadge, PreviewMailHint } from './PreviewMail.js';
import { useRef, useState, type FormEvent } from 'react';
import { Button, Disclosure, TextInput } from '@nennbox/ui';
import type { AuthLocale, EmailCodeAuth } from '../../auth.js';
import {
  cancelPasskeyCeremony,
  passkeysSupported,
  requestPasskeySignIn,
} from '../../passkeys.js';
import type { SignInCopy } from './signin-copy.js';
import { PasswordSignIn } from './PasswordSignIn.js';
import { passwordCopy } from '../security/password-copy.js';
import { RememberDevice } from './RememberDevice.js';
import { usePasskeyAutofill } from './usePasskeyAutofill.js';

type Step = 'email' | 'code' | 'password';

/** Email address, then the six-digit code. Answers never depend on whether an account exists. */
export function EmailCodeSignIn({
  auth,
  copy,
  locale,
  title,
  subtitle,
  emailHint,
  allowPasskey = true,
  allowPassword = allowPasskey && !title,
  onAuthenticated,
  onPasskeyAuthenticated,
}: {
  auth: EmailCodeAuth;
  copy: SignInCopy;
  locale: AuthLocale;
  title?: string;
  subtitle?: string;
  emailHint?: string;
  allowPasskey?: boolean;
  allowPassword?: boolean;
  onAuthenticated: (email: string) => void;
  onPasskeyAuthenticated?: () => void;
}) {
  const hostSupported = usePasskeyCapability();
  const supported = allowPasskey && hostSupported && passkeysSupported();
  const [previewTicket, setPreviewTicket] = useState<string>();
  const [step, setStep] = useState<Step>('email');
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const submitting = useRef(false);
  const [rememberMe, setRememberMe] = useState(true);
  const remember = useRef(true);
  const changeRemember = (value: boolean) => {
    remember.current = value;
    setRememberMe(value);
  };
  usePasskeyAutofill(
    supported && step === 'email',
    submitting,
    remember,
    onPasskeyAuthenticated ?? (() => onAuthenticated('')),
  );
  const deviceChoice = (
    <RememberDevice
      locale={locale}
      checked={rememberMe}
      disabled={busy}
      onChange={changeRemember}
    />
  );

  async function signInWithPasskey() {
    if (submitting.current) return;
    submitting.current = true;
    cancelPasskeyCeremony();
    setBusy(true);
    setError(null);
    try {
      if (await requestPasskeySignIn(false, undefined, rememberMe)) {
        (onPasskeyAuthenticated ?? (() => onAuthenticated('')))();
      } else {
        setError(copy.passkeyFailed);
      }
    } catch (cause) {
      if (!(cause instanceof DOMException && cause.name === 'AbortError'))
        setError(copy.passkeyFailed);
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  }

  async function guarded(task: () => Promise<void>) {
    if (submitting.current) return;
    submitting.current = true;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await task();
    } catch {
      setError(copy.unavailable);
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  }

  const sendCode = (resend: boolean) =>
    guarded(async () => {
      setPreviewTicket(undefined);
      const ticket = await auth.requestEmailCode(email.trim(), locale);
      setPreviewTicket(ticket || undefined);
      setCode('');
      setStep('code');
      if (resend) setNotice(copy.resent);
    });

  const submitEmail = (event: FormEvent) => {
    event.preventDefault();
    if (email.trim()) void sendCode(false);
  };
  const submitCode = (event: FormEvent) => {
    event.preventDefault();
    if (!/^\d{6}$/.test(code)) return setError(copy.codeInvalid);
    void redeemCode(code);
  };
  const redeemCode = (value: string) =>
    guarded(async () => {
      const result = await auth.verifyEmailCode(
        email.trim(),
        value,
        undefined,
        rememberMe,
      );
      if (result === 'authenticated') return onAuthenticated(email.trim());
      setError(copy.codeInvalid);
    });

  if (step === 'password')
    return (
      <PasswordSignIn
        auth={auth}
        locale={locale}
        initialEmail={email}
        rememberMe={rememberMe}
        onRememberMeChange={changeRemember}
        onBack={() => setStep('email')}
        onAuthenticated={onAuthenticated}
      />
    );

  if (step === 'email')
    return (
      <form onSubmit={submitEmail} noValidate className="nb-signin-form">
        <PreviewBadge />
        <h1>{title ?? copy.title}</h1>
        <p className="nb-signin-lead">{subtitle ?? copy.subtitle}</p>
        {deviceChoice}
        {supported && (
          <>
            <Button
              type="button"
              variant="secondary"
              size={48}
              disabled={busy}
              onClick={() => void signInWithPasskey()}
            >
              {busy ? copy.passkeySigningIn : copy.passkeySignIn}
            </Button>
            <p className="nb-signin-divider">{copy.passkeyOr}</p>
          </>
        )}
        {error && supported && <p role="alert">{error}</p>}
        <TextInput
          label={copy.emailLabel}
          hint={emailHint ?? copy.emailHint}
          error={supported ? undefined : (error ?? undefined)}
          type="email"
          name="email"
          autoComplete={supported ? 'username webauthn' : 'username'}
          autoFocus
          required
          value={email}
          onChange={(event) => setEmail(event.target.value)}
        />
        <Button
          type="submit"
          variant="primary"
          size={48}
          disabled={busy || !email.trim()}
        >
          {busy && !supported ? copy.sending : copy.next}
        </Button>
        {allowPassword && (
          <Button
            type="button"
            variant="text"
            size={32}
            disabled={busy}
            onClick={() => {
              cancelPasskeyCeremony();
              setError(null);
              setStep('password');
            }}
          >
            {passwordCopy[locale].signIn}
          </Button>
        )}
      </form>
    );

  return (
    <form onSubmit={submitCode} noValidate className="nb-signin-form">
      <Button
        variant="text"
        size={32}
        className="nb-signin-back"
        onClick={() => {
          setStep('email');
          setError(null);
          setNotice(null);
        }}
      >
        ‹ {copy.back}
      </Button>
      <PreviewBadge />
      <h1>{copy.codeTitle}</h1>
      <p className="nb-signin-lead">{copy.codeSent(email.trim())}</p>
      <TextInput
        label={copy.codeLabel}
        className="nb-signin-code"
        error={error ?? undefined}
        name="code"
        inputMode="numeric"
        autoComplete="one-time-code"
        pattern="[0-9]*"
        maxLength={6}
        autoFocus
        value={code}
        onChange={(event) =>
          setCode(event.target.value.replace(/\D/g, '').slice(0, 6))
        }
      />
      <PreviewMailHint
        ticket={previewTicket}
        disabled={busy}
        onCode={(value) => {
          setCode(value);
          void redeemCode(value);
        }}
      />
      {notice && <p role="status">{notice}</p>}
      {deviceChoice}
      <Button type="submit" size={48} disabled={busy || code.length !== 6}>
        {busy ? copy.verifying : copy.verify}
      </Button>
      <div className="nb-signin-links">
        <Button
          variant="text"
          size={32}
          disabled={busy}
          onClick={() => void sendCode(true)}
        >
          {copy.resend}
        </Button>
        <Button
          variant="text"
          size={32}
          onClick={() => {
            setStep('email');
            setError(null);
            setNotice(null);
          }}
        >
          {copy.otherAddress}
        </Button>
      </div>
      <Disclosure label={copy.missingTitle} className="nb-signin-help">
        <ol>
          {copy.missingSteps.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ol>
      </Disclosure>
    </form>
  );
}

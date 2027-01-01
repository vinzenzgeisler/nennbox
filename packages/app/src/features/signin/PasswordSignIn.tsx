import { useRef, useState, type FormEvent } from 'react';
import { Button, TextInput } from '@nennbox/ui';
import type { AuthLocale, EmailCodeAuth } from '../../auth.js';
import { PasswordRequestError, signInWithPassword } from '../../passwords.js';
import { passwordCopy } from '../security/password-copy.js';
import { PasswordReset } from './PasswordReset.js';
import { RememberDevice } from './RememberDevice.js';

export function PasswordSignIn({
  auth,
  locale,
  initialEmail,
  rememberMe: initialRememberMe = true,
  onRememberMeChange,
  onBack,
  onAuthenticated,
}: {
  auth: EmailCodeAuth;
  locale: AuthLocale;
  initialEmail: string;
  rememberMe?: boolean;
  onRememberMeChange?: (value: boolean) => void;
  onBack: () => void;
  onAuthenticated: (email: string) => void;
}) {
  const copy = passwordCopy[locale];
  const [email, setEmail] = useState(initialEmail);
  const [password, setPassword] = useState('');
  const [rememberMe, setRememberMe] = useState(initialRememberMe);
  const [reset, setReset] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const submitting = useRef(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting.current) return;
    if (!event.currentTarget.checkValidity()) {
      setError(
        !email.trim() ||
          !event.currentTarget.elements.namedItem('email') ||
          !(event.currentTarget.elements.namedItem('email') as HTMLInputElement)
            .validity.valid
          ? copy.emailInvalid
          : copy.required,
      );
      return;
    }
    submitting.current = true;
    setBusy(true);
    setError(undefined);
    try {
      await signInWithPassword(email.trim(), password, rememberMe);
      setPassword('');
      onAuthenticated(email.trim());
    } catch (cause) {
      setPassword('');
      setError(
        cause instanceof PasswordRequestError &&
          cause.status === 'invalid_credentials'
          ? copy.invalid
          : copy.unavailable,
      );
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  }

  if (reset)
    return (
      <PasswordReset
        auth={auth}
        locale={locale}
        initialEmail={email}
        onBack={() => setReset(false)}
        onAuthenticated={onAuthenticated}
      />
    );

  return (
    <form
      className="nb-signin-form"
      noValidate
      onSubmit={(event) => void submit(event)}
    >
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
      <h1>{copy.signIn}</h1>
      {error && <p role="alert">{error}</p>}
      <TextInput
        label={copy.email}
        type="email"
        name="email"
        autoComplete="username"
        autoFocus
        required
        value={email}
        disabled={busy}
        onChange={(event) => setEmail(event.target.value)}
      />
      <TextInput
        label={copy.password}
        type="password"
        name="password"
        autoComplete="current-password"
        required
        value={password}
        disabled={busy}
        onChange={(event) => setPassword(event.target.value)}
      />
      <RememberDevice
        locale={locale}
        checked={rememberMe}
        disabled={busy}
        onChange={(value) => {
          setRememberMe(value);
          onRememberMeChange?.(value);
        }}
      />
      <Button
        type="submit"
        size={48}
        disabled={busy || !email.trim() || !password}
      >
        {busy ? copy.signingIn : copy.signIn}
      </Button>
      <div className="nb-signin-links">
        <Button
          type="button"
          variant="text"
          size={32}
          disabled={busy}
          onClick={onBack}
        >
          {copy.emailCode}
        </Button>
        <Button
          type="button"
          variant="text"
          size={32}
          disabled={busy}
          onClick={() => {
            setPassword('');
            setReset(true);
          }}
        >
          {copy.forgot}
        </Button>
      </div>
    </form>
  );
}

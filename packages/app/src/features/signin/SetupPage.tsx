import { useEffect, useMemo, useState } from 'react';
import { Button, TextInput } from '@nennbox/ui';
import { getEmailCodeAuth, type EmailCodeAuth } from '../../auth.js';
import { EmailCodeSignIn } from './EmailCodeSignIn.js';
import { SignInFrame, useAuthLocale } from './SignInFrame.js';

const tokenPattern = /^[A-Za-z0-9_-]{32,200}$/;

/** Keep the secret out of requests and referrers: only the fragment carries it. */
function readFragmentToken(): string {
  const token = new URLSearchParams(window.location.hash.slice(1)).get('token');
  if (window.location.hash)
    window.history.replaceState(null, '', window.location.pathname);
  return token && tokenPattern.test(token) ? token : '';
}

/** First administrator: setup code, then the usual email code. Offered only while `/auth/config` says `setup`. */
export function SetupPage() {
  const [locale, copy, toggleLocale] = useAuthLocale();
  const [token, setToken] = useState(readFragmentToken);
  const [entered, setEntered] = useState(token !== '');
  const [open, setOpen] = useState<'loading' | 'open' | 'closed'>('loading');
  const base = getEmailCodeAuth();
  useEffect(() => {
    let active = true;
    void fetch('/auth/config', { cache: 'no-store' })
      .then((response) => (response.ok ? response.json() : null))
      .then((config: { setup?: unknown } | null) => {
        if (active) setOpen(config?.setup === true ? 'open' : 'closed');
      })
      .catch(() => {
        if (active) setOpen('closed');
      });
    return () => {
      active = false;
    };
  }, []);
  const auth = useMemo<EmailCodeAuth | null>(
    () =>
      base
        ? {
            requestEmailCode: base.requestEmailCode,
            verifyEmailCode: (email, code) =>
              base.verifyEmailCode(email, code, token),
          }
        : null,
    [base, token],
  );
  return (
    <SignInFrame
      copy={copy}
      locale={locale}
      onToggleLocale={toggleLocale}
      participantHint={false}
    >
      {open === 'loading' ? (
        <p role="status">{copy.loading}</p>
      ) : open === 'closed' || !auth ? (
        <>
          <p role="alert">{copy.setupUnavailable}</p>
          <p>
            <a href="/app">{copy.title}</a>
          </p>
        </>
      ) : entered ? (
        <EmailCodeSignIn
          auth={auth}
          copy={copy}
          locale={locale}
          title={copy.setupTitle}
          subtitle={copy.setupLead}
          emailHint={copy.setupEmailHint}
          onAuthenticated={() => window.location.assign('/app')}
        />
      ) : (
        <form
          className="nb-signin-form"
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            if (tokenPattern.test(token.trim())) {
              setToken(token.trim());
              setEntered(true);
            }
          }}
        >
          <h1>{copy.setupTitle}</h1>
          <p className="nb-signin-lead">{copy.setupLead}</p>
          <TextInput
            label={copy.setupTokenLabel}
            hint={copy.setupTokenHint}
            name="setup-token"
            autoComplete="off"
            autoFocus
            value={token}
            onChange={(event) => setToken(event.target.value)}
          />
          <Button
            type="submit"
            size={48}
            disabled={!tokenPattern.test(token.trim())}
          >
            {copy.setupNext}
          </Button>
        </form>
      )}
    </SignInFrame>
  );
}

import { restoreAdminReturnTo } from '../../adminReturnTo.js';
import { RuntimeCapabilitiesProvider } from './RuntimeCapabilities.js';
import { Button } from '@nennbox/ui';
import { useEffect, useState } from 'react';
import {
  getEmailCodeAuth,
  restoreAdminSession,
  signIn,
  signOut,
} from '../../auth.js';
import { EmailCodeSignIn } from '../signin/EmailCodeSignIn.js';
import { SignInFrame, useAuthLocale } from '../signin/SignInFrame.js';
import { EventFormPreview } from '../registration/EventFormPreview.js';
import { AdminApplication } from './AdminApplication.js';

/** Restores the admin session and shows sign-in or availability states before the app. */
export function AuthenticatedAdmin() {
  const [session, setSession] = useState<
    'loading' | 'ready' | 'signed-out' | 'disabled' | 'no-access' | 'error'
  >('loading');
  const [attempt, setAttempt] = useState(0);
  const [locale, copy, toggleLocale] = useAuthLocale();
  useEffect(() => {
    let active = true;
    void restoreAdminSession()
      .then((result) => {
        if (active) {
          if (result === 'ready') restoreAdminReturnTo();
          setSession(result);
        }
      })
      .catch(() => {
        if (active) setSession('error');
      });
    return () => {
      active = false;
    };
  }, [attempt]);
  if (session === 'loading')
    return (
      <main className="shell" aria-busy="true">
        <p role="status">NENNBOX lädt…</p>
      </main>
    );
  if (session === 'ready')
    return (
      <RuntimeCapabilitiesProvider>
        {window.location.pathname.match(
          /^\/app\/events\/([^/]+)\/settings\/form\/preview\/?$/,
        ) ? (
          <EventFormPreview />
        ) : (
          <AdminApplication />
        )}
      </RuntimeCapabilitiesProvider>
    );
  const codeAuth = getEmailCodeAuth();
  if (codeAuth) {
    return (
      <SignInFrame
        copy={copy}
        locale={locale}
        onToggleLocale={toggleLocale}
        participantHint={session === 'signed-out'}
      >
        {session === 'signed-out' ? (
          <EmailCodeSignIn
            auth={codeAuth}
            copy={copy}
            locale={locale}
            onAuthenticated={() => {
              setSession('loading');
              setAttempt((value) => value + 1);
            }}
          />
        ) : session === 'no-access' ? (
          <div className="nb-signin-form">
            <h1>{copy.noAccessTitle}</h1>
            <p className="nb-signin-lead">{copy.noAccessBody}</p>
            <Button
              variant="secondary"
              size={48}
              onClick={() => void signOut()}
            >
              {copy.signOut}
            </Button>
          </div>
        ) : (
          <p role="alert">
            {session === 'disabled' ? copy.notConfigured : copy.unavailablePage}
          </p>
        )}
      </SignInFrame>
    );
  }
  return (
    <main className="shell">
      <h1>NENNBOX</h1>
      {session === 'signed-out' ? (
        <>
          <p>Bitte anmelden, um die Veranstaltung zu verwalten.</p>
          <Button
            onClick={() => void signIn().catch(() => setSession('error'))}
          >
            Anmelden
          </Button>
        </>
      ) : (
        <p role="alert">
          {session === 'disabled'
            ? 'Die Anmeldung ist noch nicht eingerichtet.'
            : 'Die Anmeldung ist derzeit nicht verfügbar.'}
        </p>
      )}
    </main>
  );
}

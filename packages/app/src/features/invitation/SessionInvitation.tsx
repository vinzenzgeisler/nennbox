import { useContext, useEffect, useState } from 'react';
import { InvitationLocale } from './InvitationInfo.js';
import { Button } from '@nennbox/ui';
import {
  getAdminIdentity,
  getEmailCodeAuth,
  redeemInvitation,
  restoreInvitationSession,
  signOut,
} from '../../auth.js';
import { EmailCodeSignIn } from '../signin/EmailCodeSignIn.js';
import { SignInFrame, useAuthLocale } from '../signin/SignInFrame.js';
import type { SignInCopy } from '../signin/signin-copy.js';
import { clearInvitation } from './invitation-session.js';

type Session = 'loading' | 'ready' | 'signed-out' | 'error';

function failureText(copy: SignInCopy, cause: unknown): string {
  const code = cause instanceof Error ? cause.message : '';
  if (code === 'invitation-address-mismatch') return copy.inviteWrongAddress;
  if (code === 'invitation-signin-incomplete') return copy.inviteIncomplete;
  return copy.inviteInvalid;
}

/**
 * Invitation with built-in sign-in: link, email code, explicit consent. The
 * account is created by the first valid code, so no operator step is needed.
 */
export function SessionInvitation({
  token,
  embedded = false,
}: {
  token: string | null;
  embedded?: boolean;
}) {
  const localLocale = useAuthLocale();
  const inheritedLocale = useContext(InvitationLocale);
  const [locale, copy, toggleLocale] = inheritedLocale ?? localLocale;
  const [session, setSession] = useState<Session>('loading');
  const [attempt, setAttempt] = useState(0);
  const [busy, setBusy] = useState(false);
  const [accepted, setAccepted] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (!token) return;
    let active = true;
    void restoreInvitationSession()
      .then((result) => {
        if (active)
          setSession(result === 'signed-out' ? 'signed-out' : 'ready');
      })
      .catch(() => {
        if (active) setSession('error');
      });
    return () => {
      active = false;
    };
  }, [token, attempt]);
  const codeAuth = getEmailCodeAuth();
  async function accept() {
    if (!token || busy) return;
    setBusy(true);
    setError(null);
    try {
      await redeemInvitation(token);
      clearInvitation();
      setAccepted(true);
    } catch (cause) {
      setError(failureText(copy, cause));
    } finally {
      setBusy(false);
    }
  }
  const content = (
    <>
      {!token ? (
        <p role="alert">{copy.inviteBroken}</p>
      ) : accepted ? (
        <div className="nb-signin-form">
          <h1>{copy.inviteAccepted}</h1>
          <Button size={48} onClick={() => window.location.assign('/app')}>
            {copy.inviteContinue}
          </Button>
        </div>
      ) : session === 'loading' ? (
        <p role="status">{copy.loading}</p>
      ) : session === 'error' || !codeAuth ? (
        <p role="alert">{copy.unavailablePage}</p>
      ) : session === 'signed-out' ? (
        <EmailCodeSignIn
          auth={codeAuth}
          copy={copy}
          locale={locale}
          title={copy.inviteTitle}
          subtitle={copy.inviteIntro}
          onAuthenticated={() => {
            setSession('loading');
            setAttempt((value) => value + 1);
          }}
        />
      ) : (
        <div className="nb-signin-form">
          <h1>{copy.inviteTitle}</h1>
          <p className="nb-signin-lead">
            {copy.inviteSignedIn(getAdminIdentity()?.name ?? '')}
          </p>
          {error && <p role="alert">{error}</p>}
          <Button size={48} disabled={busy} onClick={() => void accept()}>
            {busy ? copy.inviteAccepting : copy.inviteAccept}
          </Button>
          <Button
            variant="secondary"
            size={48}
            disabled={busy}
            onClick={() => {
              clearInvitation();
              void signOut();
            }}
          >
            {copy.signOut}
          </Button>
        </div>
      )}
    </>
  );
  return embedded ? (
    content
  ) : (
    <SignInFrame
      copy={copy}
      locale={locale}
      onToggleLocale={toggleLocale}
      participantHint={false}
    >
      {content}
    </SignInFrame>
  );
}

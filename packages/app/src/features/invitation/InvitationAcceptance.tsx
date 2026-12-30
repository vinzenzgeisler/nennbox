import { useEffect, useState } from 'react';
import { Button, ButtonLink } from '@nennbox/ui';
import {
  getAdminIdentity,
  getEmailCodeAuth,
  restoreInvitationSession,
  redeemInvitation,
  signIn,
  signOut,
} from '../../auth.js';
import { SessionInvitation } from './SessionInvitation.js';
import { InvitationInfo, useInvitationLocale } from './InvitationInfo.js';
import {
  clearInvitation,
  markInvitationLogin,
  readInvitationToken,
} from './invitation-session.js';

/** Outside the administration shell: opening a link never grants membership. */
export function InvitationAcceptance() {
  const [link, setLink] = useState(() => ({
    token: readInvitationToken(),
    revision: 0,
  }));
  useEffect(() => {
    const reopen = () => {
      if (window.location.hash)
        setLink((previous) => ({
          token: readInvitationToken(),
          revision: previous.revision + 1,
        }));
    };
    window.addEventListener('hashchange', reopen);
    return () => window.removeEventListener('hashchange', reopen);
  }, []);
  return (
    <InvitationInfo key={link.revision} token={link.token}>
      <InvitationConsent token={link.token} />
    </InvitationInfo>
  );
}
function InvitationConsent({ token }: { token: string | null }) {
  const [locale, copy] = useInvitationLocale();
  const builtIn = getEmailCodeAuth() !== null;
  const [session, setSession] = useState<
    'loading' | 'ready' | 'signed-out' | 'disabled' | 'error'
  >('loading');
  const [busy, setBusy] = useState(false);
  const [accepted, setAccepted] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (!token || builtIn) return;
    let active = true;
    void restoreInvitationSession()
      .then((result) => {
        if (active) setSession(result === 'no-access' ? 'ready' : result);
      })
      .catch(() => {
        if (active) setSession('error');
      });
    return () => {
      active = false;
    };
  }, [token, builtIn]);
  async function accept() {
    if (!token || busy) return;
    setBusy(true);
    setError(null);
    try {
      await redeemInvitation(token);
      clearInvitation();
      setAccepted(true);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : copy.inviteInvalid);
    } finally {
      setBusy(false);
    }
  }
  if (builtIn) return <SessionInvitation token={token} embedded />;
  return (
    <div className="nb-signin-form">
      {accepted ? (
        <>
          <p role="status">
            {locale === 'de'
              ? 'Die Einladung wurde angenommen.'
              : 'Invitation accepted.'}
          </p>
          <ButtonLink href="/app">
            {locale === 'de' ? 'Zur Anwendung' : 'Open application'}
          </ButtonLink>
        </>
      ) : (
        <>
          {session === 'loading' && <p role="status">{copy.loading}</p>}
          {session === 'signed-out' && (
            <>
              <p>{copy.inviteIntro}</p>
              <Button
                onClick={() => {
                  markInvitationLogin();
                  void signIn().catch(() => setSession('error'));
                }}
              >
                {copy.title}
              </Button>
            </>
          )}
          {session === 'ready' && (
            <>
              <p>{copy.inviteSignedIn(getAdminIdentity()?.name ?? '')}</p>
              <Button disabled={busy} onClick={() => void accept()}>
                {busy ? copy.inviteAccepting : copy.inviteAccept}
              </Button>
              <Button
                variant="secondary"
                disabled={busy}
                onClick={() => {
                  clearInvitation();
                  void signOut().catch(() => setSession('error'));
                }}
              >
                {copy.signOut}
              </Button>
            </>
          )}
          {(session === 'error' || session === 'disabled') && (
            <p role="alert">{copy.unavailablePage}</p>
          )}
          {error && <p role="alert">{error}</p>}
        </>
      )}
    </div>
  );
}

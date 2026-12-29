import { useEffect, useState } from 'react';
import { ParticipantCard, Button } from '@nennbox/ui';
import { portalTranslations } from './portalTranslations.js';
import { usePortalLocale } from './PortalLocale.js';
import { json, portalUrl } from './useDriverPortalAccess.js';
import type { NoticeTone } from './driverPortalTypes.js';

/**
 * An expired mailed link keeps its token in the fragment; the one-click
 * resend mails a fresh link to the address the old token names (#291). The
 * component mounts once per invalid phase, so leaving the phase resets it;
 * clearing the hash after a successful resend does not reset the
 * confirmation.
 */
export function DriverPortalDeadLink({
  working,
  onNewLink,
  onNotice,
}: {
  working: boolean;
  onNewLink: () => void;
  onNotice: (message: string, tone?: NoticeTone) => void;
}) {
  const { locale } = usePortalLocale();
  const t = portalTranslations[locale];
  const [deadLink, setDeadLink] = useState(() => {
    const token = new URLSearchParams(location.hash.slice(1)).get('token');
    return token
      ? { token, maskedEmail: null as string | null, resent: false }
      : null;
  });
  const token = deadLink?.token;
  useEffect(() => {
    if (!token) return;
    let active = true;
    json(`${portalUrl}/mail-link/resend-info`, 'POST', { token })
      .then((info: { maskedEmail?: string | null }) => {
        if (!active) return;
        setDeadLink((current) =>
          current?.token === token
            ? { ...current, maskedEmail: info.maskedEmail ?? null }
            : current,
        );
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [token]);
  const resend = async () => {
    if (!deadLink) return;
    try {
      await json(`${portalUrl}/mail-link/resend`, 'POST', {
        token: deadLink.token,
        locale,
      });
      history.replaceState(
        history.state,
        '',
        location.pathname + location.search,
      );
      setDeadLink((current) =>
        current ? { ...current, resent: true } : current,
      );
    } catch {
      onNotice(t.requestError, 'error');
    }
  };
  if (!deadLink) return null;
  return (
    <ParticipantCard title={t.invalid}>
      <div role="status">
        {deadLink.maskedEmail ? (
          deadLink.resent ? (
            t.resendDone
          ) : (
            <>
              {t.expiredResendHint}{' '}
              <Button
                variant="text"
                disabled={working}
                onClick={() => void resend()}
              >
                {t.resendToMasked.replace('{email}', deadLink.maskedEmail)}
              </Button>
            </>
          )
        ) : (
          <>
            {t.newLinkHint}{' '}
            <Button variant="text" onClick={onNewLink}>
              {t.newLink}
            </Button>
          </>
        )}
      </div>
    </ParticipantCard>
  );
}

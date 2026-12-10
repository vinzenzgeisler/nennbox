import { useEffect, useState } from 'react';
import { Banner, Button, Dialog, Field } from '@nennbox/ui';
import { portalTranslations } from './portalTranslations.js';
import { usePortalLocale, type PortalLocale } from './PortalLocale.js';
import { json, portalUrl } from './useDriverPortalAccess.js';

type SessionKey = { open: boolean; locale: PortalLocale };

/**
 * Step-up for sensitive participant data (#291): a fresh 6-digit code from
 * the mailbox (or a link younger than 15 minutes) unlocks health data and the
 * identifying details (birth date, address, phone, licence number) for 15
 * minutes. Erasure-only sessions never reach this dialog.
 */
export function DriverPortalStepUp({
  open,
  onClose,
  onConfirmed,
}: {
  open: boolean;
  onClose: () => void;
  onConfirmed: () => void;
}) {
  const { locale } = usePortalLocale();
  const t = portalTranslations[locale];
  const [phase, setPhase] = useState<'send' | 'sent' | 'error'>('send');
  const [code, setCode] = useState('');
  const [confirming, setConfirming] = useState(false);
  // Reset while rendering (React-sanctioned pattern), not in an effect: every
  // (re)open or locale switch starts a fresh send phase with an empty field.
  const [session, setSession] = useState<SessionKey>({ open, locale });
  if (open !== session.open || (open && locale !== session.locale)) {
    setSession({ open, locale });
    if (open) {
      setPhase('send');
      setCode('');
      setConfirming(false);
    }
  }
  useEffect(() => {
    if (!open) return;
    let active = true;
    json(`${portalUrl}/step-up/request`, 'POST', { locale })
      .then(() => {
        if (active) setPhase('sent');
      })
      .catch(() => {
        if (active) setPhase('error');
      });
    return () => {
      active = false;
    };
  }, [session, open, locale]);
  const busy = phase === 'send' || confirming;
  const confirm = async () => {
    if (!/^\d{6}$/.test(code)) return;
    setConfirming(true);
    try {
      await json(`${portalUrl}/step-up/confirm`, 'POST', { code });
      onConfirmed();
      onClose();
    } catch {
      setPhase('error');
    } finally {
      setConfirming(false);
    }
  };
  return (
    <Dialog
      open={open}
      title={t.stepUpTitle}
      closeLabel={t.close}
      onClose={onClose}
      actions={
        <>
          <Button variant="secondary" onClick={onClose} disabled={busy}>
            {t.close}
          </Button>
          <Button
            variant="primary"
            disabled={busy || !/^\d{6}$/.test(code)}
            onClick={() => void confirm()}
          >
            {t.stepUpConfirm}
          </Button>
        </>
      }
    >
      <p>{t.stepUpHint}</p>
      {phase === 'sent' && <Banner tone="success">{t.stepUpSent}</Banner>}
      {phase === 'error' && <Banner tone="error">{t.stepUpError}</Banner>}
      <Field
        label={t.stepUpCode}
        inputMode="numeric"
        autoComplete="one-time-code"
        maxLength={6}
        value={code}
        onChange={(event) =>
          setCode(event.target.value.replace(/\D/g, '').slice(0, 6))
        }
      />
    </Dialog>
  );
}

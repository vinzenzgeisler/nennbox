import { useEffect, useState } from 'react';
import { Banner, Button, Dialog, Field } from '@nennbox/ui';
import { portalTranslations } from './portalTranslations.js';
import { usePortalLocale } from './PortalLocale.js';
import { json, portalUrl } from './useDriverPortalAccess.js';

/**
 * Step-up for sensitive participant data (#291): a fresh 6-digit code from
 * the mailbox (or a link younger than 15 minutes) unlocks health data for
 * 15 minutes. Erasure-only sessions never reach this dialog.
 */
export function DriverPortalStepUp({
  open,
  working,
  onClose,
  onConfirmed,
}: {
  open: boolean;
  working: boolean;
  onClose: () => void;
  onConfirmed: () => void;
}) {
  const { locale } = usePortalLocale();
  const t = portalTranslations[locale];
  const [phase, setPhase] = useState<'send' | 'sent' | 'error'>('send');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!open) return;
    setPhase('send');
    setCode('');
    setBusy(true);
    json(`${portalUrl}/step-up/request`, 'POST', { locale })
      .then(() => setPhase('sent'))
      .catch(() => setPhase('error'))
      .finally(() => setBusy(false));
  }, [open, locale]);
  const confirm = async () => {
    if (!/^\d{6}$/.test(code)) return;
    setBusy(true);
    try {
      await json(`${portalUrl}/step-up/confirm`, 'POST', { code });
      onConfirmed();
      onClose();
    } catch {
      setPhase('error');
    } finally {
      setBusy(false);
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

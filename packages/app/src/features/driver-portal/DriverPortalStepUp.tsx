import { useEffect, useState, type FormEvent } from 'react';
import { Banner, Button, Dialog, Field } from '@nennbox/ui';
import { portalTranslations } from './portalTranslations.js';
import { usePortalLocale, type PortalLocale } from './PortalLocale.js';
import { json, portalUrl } from './useDriverPortalAccess.js';
import type { StepUpChallenge } from './driverPortalTypes.js';

type SessionKey = { open: boolean; locale: PortalLocale };
type Mode = 'question' | 'code';

const startMode = (challenge: StepUpChallenge | null | undefined): Mode =>
  challenge && challenge.kind !== 'code' && challenge.attemptsLeft > 0
    ? 'question'
    : 'code';

/**
 * Step-up for sensitive participant data (#291). The default is a security
 * question, as with a parcel service: the postal code of the registered
 * address, else the birth date. A right answer unlocks health data and the
 * identifying details for 24 hours, without a second mail. Without either on
 * record, or after five wrong answers, a 6-digit code from the mailbox (valid
 * 15 minutes) is the way; it stays available as "Instead, code by mail".
 * Erasure-only sessions never reach this dialog.
 */
export function DriverPortalStepUp({
  open,
  challenge,
  onClose,
  onConfirmed,
}: {
  open: boolean;
  challenge: StepUpChallenge | null | undefined;
  onClose: () => void;
  onConfirmed: () => void;
}) {
  const { locale } = usePortalLocale();
  const t = portalTranslations[locale];
  const [mode, setMode] = useState<Mode>(startMode(challenge));
  const [phase, setPhase] = useState<'idle' | 'sent' | 'error'>('idle');
  const [answer, setAnswer] = useState('');
  const [code, setCode] = useState('');
  const [left, setLeft] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  // Reset while rendering (React-sanctioned pattern), not in an effect: every
  // (re)open or locale switch starts afresh with empty fields.
  const [session, setSession] = useState<SessionKey>({ open, locale });
  if (open !== session.open || (open && locale !== session.locale)) {
    setSession({ open, locale });
    if (open) {
      setMode(startMode(challenge));
      setPhase('idle');
      setAnswer('');
      setCode('');
      setLeft(null);
      setBusy(false);
    }
  }
  const kind = challenge?.kind === 'dateOfBirth' ? 'dateOfBirth' : 'postalCode';
  const mailing = open && mode === 'code';
  // The mail goes out only when the code way is taken, never while the
  // security question is on screen.
  useEffect(() => {
    if (!mailing) return;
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
  }, [mailing, session, locale]);
  const answerQuestion = async () => {
    if (answer.trim() === '') return;
    setBusy(true);
    try {
      const result = (await json(`${portalUrl}/step-up/challenge`, 'POST', {
        answer: answer.trim(),
      })) as { confirmed: boolean; attemptsLeft: number };
      if (result.confirmed) {
        onConfirmed();
        onClose();
        return;
      }
      setAnswer('');
      setLeft(result.attemptsLeft);
      setPhase('error');
      // Used up: only the mailed code is left.
      if (result.attemptsLeft <= 0) setMode('code');
    } catch {
      setPhase('error');
    } finally {
      setBusy(false);
    }
  };
  const confirmCode = async () => {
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
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    void (mode === 'question' ? answerQuestion() : confirmCode());
  };
  const question = mode === 'question';
  const title = question
    ? kind === 'dateOfBirth'
      ? t.challengeTitleBirthDate
      : t.challengeTitlePostalCode
    : t.stepUpTitle;
  const wrong =
    phase !== 'error'
      ? null
      : question
        ? left === null
          ? t.challengeError
          : left === 1
            ? t.challengeWrongOne
            : t.challengeWrong.replace('{count}', String(left))
        : t.stepUpError;
  const locked = !question && left === 0;
  return (
    <Dialog
      appearance="participant"
      open={open}
      title={title}
      closeLabel={t.close}
      onClose={onClose}
      actions={
        <>
          <Button variant="secondary" onClick={onClose} disabled={busy}>
            {t.close}
          </Button>
          <Button
            variant="primary"
            disabled={
              busy || (question ? answer.trim() === '' : !/^\d{6}$/.test(code))
            }
            onClick={() => void (question ? answerQuestion() : confirmCode())}
          >
            {t.stepUpConfirm}
          </Button>
        </>
      }
    >
      <form onSubmit={submit} noValidate>
        {question ? (
          <>
            {!wrong && <p>{t.challengeHint}</p>}
            <Field
              announceError
              label={
                kind === 'dateOfBirth'
                  ? t.challengeBirthDate
                  : t.challengePostalCode
              }
              {...(wrong ? { error: wrong } : {})}
              type={kind === 'dateOfBirth' ? 'date' : 'text'}
              inputMode={kind === 'dateOfBirth' ? undefined : 'text'}
              autoComplete={kind === 'dateOfBirth' ? 'bday' : 'postal-code'}
              maxLength={kind === 'dateOfBirth' ? undefined : 12}
              value={answer}
              onChange={(event) => setAnswer(event.target.value)}
            />
            <Button
              variant="text"
              type="button"
              disabled={busy}
              onClick={() => {
                setPhase('idle');
                setMode('code');
              }}
            >
              {t.challengeUseCode}
            </Button>
          </>
        ) : (
          <>
            {!wrong && <p>{t.stepUpHint}</p>}
            {locked && (
              <Banner variant="line" tone="warning">
                {t.challengeLocked}
              </Banner>
            )}
            {phase === 'sent' && <p role="status">{t.stepUpSent}</p>}
            <Field
              announceError
              label={t.stepUpCode}
              {...(wrong ? { error: wrong } : {})}
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={6}
              value={code}
              onChange={(event) =>
                setCode(event.target.value.replace(/\D/g, '').slice(0, 6))
              }
            />
          </>
        )}
      </form>
    </Dialog>
  );
}

import { useEffect, useId, useState } from 'react';
import {
  AppActions,
  AppButton,
  AppNotice,
  AppSection,
  AppSelect,
  AppTextInput,
} from '@nennbox/ui';
import { adminFetch, type AuthLocale } from '../../auth.js';
import {
  useEventScoped,
  useSessionPermission,
} from '../shell/SessionPermissions.js';
import { sessionLifetimeCopy } from './session-lifetime-copy.js';

const path = '/admin/organization/staff-session-policy';
const day = 86_400_000;
type Policy = { idleTimeoutMs: number; absoluteTimeoutMs: number };
const choices = [day / 2, day, 7 * day, 30 * day];
function parsePolicy(value: unknown): Policy {
  const policy = value as Policy | null;
  if (
    !policy ||
    !choices.includes(policy.idleTimeoutMs) ||
    !Number.isInteger(policy.absoluteTimeoutMs / day) ||
    policy.absoluteTimeoutMs < day ||
    policy.absoluteTimeoutMs > 90 * day
  )
    throw new Error('Invalid session policy');
  return policy;
}

export function SessionLifetimeSettings({ locale }: { locale: AuthLocale }) {
  const t = sessionLifetimeCopy[locale].messages;
  const admin = useSessionPermission('role:admin');
  const eventScoped = useEventScoped();
  const canEdit = admin && !eventScoped;
  const hintId = useId();
  const [policy, setPolicy] = useState<Policy | null>(null);
  const [idle, setIdle] = useState(7 * day);
  const [absolute, setAbsolute] = useState('30');
  const [error, setError] = useState('');
  const [denied, setDenied] = useState(false);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    if (!canEdit) return;
    const controller = new AbortController();
    void adminFetch(path, { cache: 'no-store', signal: controller.signal })
      .then(async (response) => {
        if (controller.signal.aborted) return;
        if (response.status === 403) return setDenied(true);
        if (!response.ok) throw new Error();
        const value = parsePolicy(await response.json());
        if (controller.signal.aborted) return;
        setPolicy(value);
        setIdle(value.idleTimeoutMs);
        setAbsolute(String(value.absoluteTimeoutMs / day));
        setError('');
      })
      .catch(() => {
        if (!controller.signal.aborted) setError(t.loadError);
      });
    return () => controller.abort();
  }, [canEdit, revision, t.loadError]);
  const absoluteDays = Number(absolute);
  const valid =
    Number.isInteger(absoluteDays) && absoluteDays >= 1 && absoluteDays <= 90;
  const changed =
    policy &&
    (idle !== policy.idleTimeoutMs ||
      absoluteDays * day !== policy.absoluteTimeoutMs);
  const save = async () => {
    if (!canEdit || denied || busy || !policy || !valid || !changed) return;
    setBusy(true);
    setError('');
    setSaved(false);
    try {
      const response = await adminFetch(path, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          idleTimeoutMs: idle,
          absoluteTimeoutMs: absoluteDays * day,
        }),
      });
      if (response.status === 403) return setDenied(true);
      if (!response.ok) throw new Error();
      const value = parsePolicy(await response.json());
      setPolicy(value);
      setIdle(value.idleTimeoutMs);
      setAbsolute(String(value.absoluteTimeoutMs / day));
      setSaved(true);
    } catch {
      setError(t.saveError);
    } finally {
      setBusy(false);
    }
  };
  if (!canEdit) return null;
  return (
    <AppSection appearance="card" title={t.title} description={t.description}>
      {denied ? (
        <AppNotice tone="info">{t.denied}</AppNotice>
      ) : (
        <>
          {error && <AppNotice tone="error">{error}</AppNotice>}
          {!policy && !error && <p role="status">{t.loading}</p>}
          {!policy && error && (
            <AppButton
              onClick={() => {
                setError('');
                setRevision((value) => value + 1);
              }}
            >
              {t.retry}
            </AppButton>
          )}
          {policy && (
            <form
              className="nb-app-stack"
              onSubmit={(event) => {
                event.preventDefault();
                void save();
              }}
            >
              <AppSelect
                label={t.idle}
                value={idle}
                aria-describedby={hintId}
                disabled={busy}
                onChange={(event) => {
                  setIdle(Number(event.target.value));
                  setSaved(false);
                }}
              >
                {[t.hours12, t.day1, t.days7, t.days30].map((label, index) => (
                  <option key={label} value={choices[index]}>
                    {label}
                  </option>
                ))}
              </AppSelect>
              <p id={hintId}>{t.hint}</p>
              <AppTextInput
                label={t.absolute}
                hint={t.absoluteHint}
                type="number"
                min={1}
                max={90}
                step={1}
                required
                value={absolute}
                disabled={busy}
                onChange={(event) => {
                  setAbsolute(event.target.value);
                  setSaved(false);
                }}
              />
              {saved && <p role="status">{t.saved}</p>}
              <AppActions>
                <AppButton
                  type="submit"
                  tone="primary"
                  disabled={busy || !valid || !changed}
                >
                  {busy ? t.saving : t.save}
                </AppButton>
              </AppActions>
            </form>
          )}
        </>
      )}
    </AppSection>
  );
}

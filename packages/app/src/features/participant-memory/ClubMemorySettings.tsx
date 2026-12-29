import { useEffect, useState } from 'react';
import {
  ParticipantMemorySettingsSchema,
  participantMemoryRetentionOptions,
  type ParticipantMemorySettings,
} from '@nennbox/contracts';
import {
  AppActions,
  AppButton,
  AppCheckbox,
  AppDialog,
  AppNotice,
  AppSection,
  AppSelect,
  AppStatusPill,
  AppView,
} from '@nennbox/ui';
import { adminFetch } from '../../auth.js';
import { useSessionPermission } from '../shell/SessionPermissions.js';
import { detectAuthLocale } from '../signin/signin-copy.js';
import { clubMemoryCopy } from './club-memory-copy.js';

const path = '/admin/participant-memory';
async function loadClubMemory(signal: AbortSignal) {
  const response = await adminFetch(path, { cache: 'no-store', signal });
  if (!response.ok) throw new Error();
  return ParticipantMemorySettingsSchema.parse(await response.json());
}
export function ClubMemorySettings({
  locale = detectAuthLocale(),
}: {
  locale?: 'de' | 'en';
}) {
  const t = clubMemoryCopy[locale].messages;
  const canEdit = useSessionPermission('organization:update');
  const [settings, setSettings] = useState<ParticipantMemorySettings | null>(
    null,
  );
  const [enabled, setEnabled] = useState(false);
  const [days, setDays] = useState<number | null>(null);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    if (canEdit)
      void loadClubMemory(controller.signal)
        .then((value) => {
          if (controller.signal.aborted) return;
          setError('');
          setSettings(value);
          setEnabled(value.enabled);
          setDays(value.retentionDays);
        })
        .catch(() => {
          if (!controller.signal.aborted) setError(t.loadError);
        });
    return () => controller.abort();
  }, [canEdit, revision, t.loadError]);
  const save = async () => {
    if (!settings || !canEdit || busy) return;
    setBusy(true);
    setError('');
    setSaved(false);
    try {
      const response = await adminFetch(path, {
        method: 'PUT',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          enabled,
          ...(days !== settings.retentionDays ? { retentionDays: days } : {}),
        }),
      });
      if (!response.ok) throw new Error();
      const value = ParticipantMemorySettingsSchema.parse(
        await response.json(),
      );
      setSettings(value);
      setEnabled(value.enabled);
      setDays(value.retentionDays);
      setConfirm(false);
      setSaved(true);
    } catch {
      setError(t.saveError);
      setConfirm(false);
    } finally {
      setBusy(false);
    }
  };
  const months = (value: number) =>
    new Intl.NumberFormat(locale, { maximumFractionDigits: 1 }).format(
      (value * 12) / participantMemoryRetentionOptions[0].days,
    );
  const label = (text: string, value: string | number) =>
    text.replace('{months}', String(value));
  const options = participantMemoryRetentionOptions.filter(
    (option) =>
      settings &&
      option.days >= settings.bounds.minimumDays &&
      option.days <= settings.bounds.maximumDays,
  );
  const changed =
    settings &&
    (settings.enabled !== enabled || settings.retentionDays !== days);
  return (
    <AppView>
      <AppSection title={t.title} description={t.description}>
        {!canEdit ? (
          <AppNotice tone="info">{t.denied}</AppNotice>
        ) : (
          <>
            {error && <AppNotice tone="error">{error}</AppNotice>}
            {!settings && !error && <p role="status">{t.loading}</p>}
            {!settings && error && (
              <AppButton
                onClick={() => {
                  setError('');
                  setRevision((value) => value + 1);
                }}
              >
                {t.retry}
              </AppButton>
            )}
            {saved && <p role="status">{t.saved}</p>}
          </>
        )}
      </AppSection>
      {canEdit && settings && (
        <>
          <AppSection
            appearance="card"
            title={t.heading}
            status={
              <AppStatusPill status={settings.enabled ? 'zu' : 'offen'}>
                {settings.enabled ? t.on : t.off}
              </AppStatusPill>
            }
          >
            <p>{t.scope}</p>
            <AppCheckbox
              label={t.enabled}
              checked={enabled}
              disabled={busy}
              onChange={(event) => {
                setEnabled(event.target.checked);
                setSaved(false);
              }}
            />
            {!enabled && <p>{t.inactive}</p>}
            <AppSelect
              label={t.retention}
              value={days ?? 'default'}
              disabled={busy}
              onChange={(event) => {
                setDays(
                  event.target.value === 'default'
                    ? null
                    : Number(event.target.value),
                );
                setSaved(false);
              }}
            >
              <option value="default">
                {label(t.standard, months(settings.bounds.defaultDays))}
              </option>
              {days !== null &&
                !options.some((option) => option.days === days) && (
                  <option value={days}>
                    {label(t.custom, months(settings.effectiveRetentionDays))}
                  </option>
                )}
              {options.map((option) => (
                <option key={option.days} value={option.days}>
                  {label(t.months, option.months)}
                </option>
              ))}
            </AppSelect>
            <p>{t.bounds}</p>
            <p>{t.future}</p>
            <AppActions>
              <AppButton
                tone="primary"
                disabled={busy || !changed}
                onClick={() => {
                  if (settings.enabled && !enabled) setConfirm(true);
                  else void save();
                }}
              >
                {busy ? t.saving : t.save}
              </AppButton>
            </AppActions>
          </AppSection>
          <AppSection appearance="card" title={t.privacy}>
            <p>{t.consent}</p>
          </AppSection>
        </>
      )}
      <AppDialog
        open={confirm}
        title={t.confirmTitle}
        closeLabel={t.close}
        onClose={() => {
          if (!busy) setConfirm(false);
        }}
        actions={
          <>
            <AppButton disabled={busy} onClick={() => setConfirm(false)}>
              {t.cancel}
            </AppButton>
            <AppButton
              tone="danger"
              disabled={busy}
              onClick={() => void save()}
            >
              {busy ? t.saving : t.disable}
            </AppButton>
          </>
        }
      >
        <p>{t.confirmText}</p>
      </AppDialog>
    </AppView>
  );
}

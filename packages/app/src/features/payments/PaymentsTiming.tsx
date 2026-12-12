import { useCallback, useState } from 'react';
import {
  AppActions,
  AppButton,
  AppCheckbox,
  AppNotice,
  AppSection,
  AppSelect,
  AppTextInput,
  AppView,
  useCompactTouch,
} from '@nennbox/ui';
import type { PaymentTimingSettings } from '@nennbox/contracts';
import { LoadingNotice, RemoteError } from '../remote/RemoteNotice.js';
import { useRemoteResource } from '../remote/useRemoteResource.js';
import { paymentsApi } from './paymentsApi.js';
import './payments.css';
import './payments-mobile.css';

/** Due date and reminder rule of one event (admin only). */
export function PaymentsTiming({ eventId }: { eventId: string }) {
  const load = useCallback(
    (signal: AbortSignal) => paymentsApi.timing(eventId, signal),
    [eventId],
  );
  const { state, reload } = useRemoteResource(load);
  if (state.status === 'loading')
    return <LoadingNotice subject="Die Fristen" />;
  if (state.status === 'error')
    return (
      <RemoteError
        appDesign
        subject="Die Fristen"
        kind={state.kind}
        onRetry={reload}
      />
    );
  return <TimingForm eventId={eventId} initial={state.data} />;
}

const days = (value: string, max: number): number | null =>
  /^\d{1,3}$/.test(value) && Number(value) <= max ? Number(value) : null;

function TimingForm({
  eventId,
  initial,
}: {
  eventId: string;
  initial: PaymentTimingSettings;
}) {
  const compact = useCompactTouch();
  const [basis, setBasis] = useState(initial.invoiceBasis);
  const [dueDays, setDueDays] = useState(String(initial.dueDays));
  const [cap, setCap] = useState(initial.dueCap);
  const [automatic, setAutomatic] = useState(initial.remindersAutomatic);
  const [levels, setLevels] = useState(String(initial.reminderLevels));
  const [first, setFirst] = useState(String(initial.reminderFirstDays));
  const [second, setSecond] = useState(String(initial.reminderSecondDays));
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{
    text: string;
    tone: 'success' | 'error';
  } | null>(null);
  const due = days(dueDays, 365);
  const firstDays = days(first, 180);
  const secondDays = days(second, 365);
  const levelCount = levels === '1' ? 1 : 2;
  const valid =
    due !== null &&
    firstDays !== null &&
    secondDays !== null &&
    (levelCount === 1 || secondDays > firstDays);
  const save = async () => {
    if (!valid) return;
    setBusy(true);
    const outcome = await paymentsApi.saveTiming(eventId, {
      invoiceBasis: basis,
      dueDays: due,
      dueCap: cap,
      remindersAutomatic: automatic,
      reminderLevels: levelCount,
      reminderFirstDays: firstDays,
      reminderSecondDays: secondDays,
    });
    setBusy(false);
    setNotice(
      outcome.ok
        ? { text: 'Fristen und Erinnerungen gespeichert.', tone: 'success' }
        : { text: outcome.message, tone: 'error' },
    );
  };
  return (
    <AppView className={compact ? 'nb-pay-form' : undefined}>
      <AppSection
        title="Fälligkeit"
        description={
          compact
            ? ''
            : 'Wann eine Zahlung erwartet wird. Die Frist gilt für unbezahlte Rechnungen, die noch nicht erinnert wurden.'
        }
      >
        <AppSelect
          label="Forderung ab"
          value={basis}
          onChange={(e) => setBasis(e.target.value as typeof basis)}
        >
          <option value="admission">Zulassung</option>
          <option value="registration">Anmeldung</option>
        </AppSelect>
        <AppTextInput
          label="Frist in Tagen"
          inputMode="numeric"
          value={dueDays}
          onChange={(e) => setDueDays(e.target.value)}
          {...(due === null ? { 'aria-invalid': true } : {})}
        />
        <AppSelect
          label="Spätestens"
          value={cap}
          onChange={(e) => setCap(e.target.value as typeof cap)}
        >
          <option value="none">Ohne Obergrenze</option>
          <option value="registration_close">Nennschluss</option>
          <option value="event_start">Veranstaltungsbeginn</option>
        </AppSelect>
      </AppSection>
      <AppSection
        title="Erinnerungen"
        description={
          compact
            ? ''
            : 'Freundliche Erinnerungen ohne Mahngebühren. Wer vor Ort zahlen kann, wird in der Mail darauf hingewiesen.'
        }
      >
        <AppCheckbox
          label="Erinnerungen automatisch senden"
          checked={automatic}
          onChange={(e) => setAutomatic(e.target.checked)}
        />
        <AppSelect
          label="Stufen"
          value={levels}
          onChange={(e) => setLevels(e.target.value)}
        >
          <option value="1">Eine Erinnerung</option>
          <option value="2">Zwei Erinnerungen</option>
        </AppSelect>
        <AppTextInput
          label="Erste Erinnerung nach (Tage nach Fälligkeit)"
          inputMode="numeric"
          value={first}
          onChange={(e) => setFirst(e.target.value)}
          {...(firstDays === null ? { 'aria-invalid': true } : {})}
        />
        {levelCount === 2 && (
          <AppTextInput
            label="Zweite Erinnerung nach (Tage nach Fälligkeit)"
            inputMode="numeric"
            value={second}
            onChange={(e) => setSecond(e.target.value)}
            hint="Muss nach der ersten Erinnerung liegen."
            {...(secondDays === null || secondDays <= (firstDays ?? 0)
              ? { 'aria-invalid': true }
              : {})}
          />
        )}
      </AppSection>
      <AppActions>
        <AppButton
          tone="primary"
          disabled={busy || !valid}
          onClick={() => void save()}
        >
          {busy ? 'Wird gespeichert …' : 'Speichern'}
        </AppButton>
        {notice && <AppNotice tone={notice.tone}>{notice.text}</AppNotice>}
      </AppActions>
    </AppView>
  );
}

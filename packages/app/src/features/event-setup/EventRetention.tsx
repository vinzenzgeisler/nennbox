import { useEffect, useRef, useState } from 'react';
import { z } from 'zod';
import {
  AppActions,
  AppValueRow,
  AppButton,
  AppDialog,
  AppNotice,
  AppSection,
  AppTextInput,
} from '@nennbox/ui';
import { adminFetch } from '../../auth.js';
import { request } from './eventSetupApi.js';

const Retention = z.object({
  participantMonths: z.number().int().min(3).max(36),
  healthDeleteOn: z.string().nullable(),
  participantDeleteOn: z.string().nullable(),
  erasedAt: z.string().nullable(),
  counts: z.object({
    entries: z.number(),
    groups: z.number(),
    documents: z.number(),
    healthGroups: z.number(),
  }),
  accountingRetained: z.boolean(),
});
type Preview = z.infer<typeof Retention>;
const date = (value: string | null) =>
  value
    ? new Intl.DateTimeFormat('de-DE', {
        timeZone: 'UTC',
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
      }).format(new Date(value))
    : 'Noch nicht festgelegt';

export function EventRetention({
  eventId,
  eventName,
  onDeleted,
  archived,
  disabled = false,
  onExport,
}: {
  eventId: string;
  eventName: string;
  onDeleted?: (() => void) | undefined;
  archived: boolean;
  disabled?: boolean;
  onExport?: (() => void) | undefined;
}) {
  const [preview, setPreview] = useState<Preview | null>(null);
  const [months, setMonths] = useState('12');
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [confirmation, setConfirmation] = useState('');
  const lock = useRef(false);
  const url = `/admin/events/${encodeURIComponent(eventId)}/retention`;
  useEffect(() => {
    const controller = new AbortController();
    void request(url, Retention, { signal: controller.signal })
      .then((value) => {
        if (controller.signal.aborted) return;
        setPreview(value);
        setMonths(String(value.participantMonths));
      })
      .catch((cause: unknown) => {
        if (!controller.signal.aborted)
          setError(
            cause instanceof Error
              ? cause.message
              : 'Löschfristen konnten nicht geladen werden.',
          );
      });
    return () => controller.abort();
  }, [url]);
  const valid =
    /^\d+$/.test(months) && Number(months) >= 3 && Number(months) <= 36;
  async function perform(erase: boolean) {
    if (
      lock.current ||
      disabled ||
      (!erase && !valid) ||
      (erase && confirmation !== eventName)
    )
      return;
    lock.current = true;
    setBusy(true);
    setError('');
    setMessage('');
    try {
      const response = await adminFetch(
        erase
          ? `/admin/events/${encodeURIComponent(eventId)}`
          : '/admin/organization/retention',
        {
          method: erase ? 'DELETE' : 'PATCH',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(
            erase ? { confirmation } : { participantMonths: Number(months) },
          ),
        },
      );
      if (!response.ok) {
        const body = await response.json().catch(() => null);
        throw new Error(
          body?.error ?? `Speichern fehlgeschlagen (${response.status}).`,
        );
      }
      if (erase) {
        setConfirm(false);
        onDeleted?.();
        setMessage('Veranstaltung endgültig gelöscht.');
        return;
      }
      const updated = await request(url, Retention);
      setPreview(updated);
      setMonths(String(updated.participantMonths));
      setConfirm(false);
      setConfirmation('');
      setMessage('Aufbewahrungsfrist für den Verein gespeichert.');
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : 'Speichern fehlgeschlagen.',
      );
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  return (
    <AppSection appearance="card" title="Aufbewahrung und Export">
      <p>
        Gesundheitsdaten werden 14 Tage nach Veranstaltungsende getrennt von den
        übrigen Teilnehmerdaten gelöscht. Buchhaltungsbelege bleiben
        entsprechend ihrer gesetzlichen Aufbewahrungspflicht erhalten.
      </p>
      {preview && (
        <div className="nb-app-stack">
          <h3>Löschvorschau</h3>
          <AppValueRow label="Gesundheitsdaten löschen am">
            {date(preview.healthDeleteOn)}
          </AppValueRow>
          <AppValueRow label="Teilnehmerdaten löschen am">
            {date(preview.participantDeleteOn)}
          </AppValueRow>
          <AppValueRow label="Gesundheitsdaten zur Löschung">
            {preview.counts.healthGroups} Anmeldungen
          </AppValueRow>
          <AppValueRow label="Teilnehmerdaten zur Anonymisierung">
            {preview.counts.groups} Anmeldungen, {preview.counts.entries} Starts
          </AppValueRow>
          <AppValueRow label="Unterlagen zur Löschung">
            {preview.counts.documents} Unterlagen
          </AppValueRow>
          {preview.erasedAt && (
            <AppValueRow label="Personenbezogene Daten gelöscht am">
              {date(preview.erasedAt)}
            </AppValueRow>
          )}
        </div>
      )}
      <form
        onSubmit={(event) => {
          event.preventDefault();
          void perform(false);
        }}
        className="nb-app-stack"
      >
        <AppTextInput
          label="Teilnehmerdaten aufbewahren (Monate)"
          type="number"
          min={3}
          max={36}
          step={1}
          required
          value={months}
          disabled={!preview || busy || disabled}
          onChange={(event) => setMonths(event.target.value)}
          hint="3 bis 36 Monate nach Veranstaltungsende. Diese Einstellung gilt für den gesamten Verein."
        />
        <AppActions>
          <AppButton
            type="submit"
            tone="secondary"
            disabled={!preview || !valid || busy || disabled}
          >
            Aufbewahrungsfrist speichern
          </AppButton>
        </AppActions>
      </form>
      {onExport && (
        <AppButton disabled={disabled || busy} onClick={onExport}>
          CSV exportieren
        </AppButton>
      )}
      {archived && preview && !preview.erasedAt && (
        <AppButton
          tone="danger"
          disabled={busy || disabled}
          onClick={() => {
            setError('');
            setConfirm(true);
          }}
        >
          Veranstaltung endgültig löschen
        </AppButton>
      )}
      {message && <AppNotice tone="success">{message}</AppNotice>}
      {error && !confirm && <AppNotice tone="error">{error}</AppNotice>}
      {confirm && (
        <AppDialog
          open
          title="Veranstaltung endgültig löschen?"
          closeLabel="Dialog schließen"
          onClose={() => {
            if (!busy) setConfirm(false);
          }}
          actions={
            <>
              <AppButton
                tone="secondary"
                disabled={busy}
                onClick={() => setConfirm(false)}
              >
                Abbrechen
              </AppButton>
              <AppButton
                tone="danger"
                disabled={busy || disabled || confirmation !== eventName}
                onClick={() => void perform(true)}
              >
                Endgültig löschen
              </AppButton>
            </>
          }
        >
          <p>
            Die Veranstaltung und ihre Teilnehmerdaten werden unwiderruflich
            gelöscht. Existieren Buchhaltungsbelege, wird die Löschung
            abgelehnt; verwende dann das Archiv und die automatischen
            Löschfristen.
          </p>
          <AppTextInput
            label="Veranstaltungsname zur Bestätigung"
            value={confirmation}
            disabled={busy}
            onChange={(event) => setConfirmation(event.target.value)}
            hint={eventName}
          />
          {error && <AppNotice tone="error">{error}</AppNotice>}
        </AppDialog>
      )}
    </AppSection>
  );
}

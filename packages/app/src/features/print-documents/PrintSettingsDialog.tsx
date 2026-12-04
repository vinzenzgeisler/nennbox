import { useEffect, useRef, useState } from 'react';
import { AppButton, Checkbox, FormDialog, Textarea } from '@nennbox/ui';
import {
  FIELDS,
  STATIONS,
  loadPrintSettings,
  savePrintSettings,
  type PrintSettings,
} from './printApi.js';

export function PrintSettingsDialog({
  eventId,
  onClose,
}: {
  eventId: string;
  onClose: () => void;
}) {
  const [settings, setSettings] = useState<PrintSettings | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [revision, retry] = useState(0);
  const scope = useRef<AbortController | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    scope.current = controller;
    loadPrintSettings(eventId, controller.signal)
      .then((value) => {
        if (!controller.signal.aborted) {
          setSettings(value);
          setError('');
        }
      })
      .catch(() => {
        if (!controller.signal.aborted)
          setError('Druckeinstellungen konnten nicht geladen werden.');
      });
    return () => controller.abort();
  }, [eventId, revision]);
  function toggle(key: 'stations' | 'fields', value: string) {
    setSettings(
      (current) =>
        current && {
          ...current,
          [key]: current[key].includes(value)
            ? current[key].filter((item) => item !== value)
            : [...current[key], value],
        },
    );
  }
  async function save() {
    if (!settings || busy || !scope.current) return;
    const signal = scope.current.signal;
    setBusy(true);
    setError('');
    try {
      await savePrintSettings(eventId, settings, signal);
      if (!signal.aborted) onClose();
    } catch (cause) {
      if (!signal.aborted)
        setError(
          cause instanceof Error ? cause.message : 'Speichern fehlgeschlagen.',
        );
    } finally {
      if (!signal.aborted) setBusy(false);
    }
  }
  return (
    <FormDialog
      open
      title="Druckeinstellungen"
      cancelLabel="Schließen"
      closeLabel="Dialog schließen"
      confirmLabel="Speichern"
      busy={busy}
      confirmDisabled={
        !settings ||
        !settings.waiverText.trim() ||
        !settings.fields.length ||
        !settings.stations.length
      }
      error={error}
      onClose={onClose}
      onConfirm={() => void save()}
    >
      {!settings ? (
        <>
          <p role="status">Einstellungen laden …</p>
          {error && (
            <AppButton onClick={() => retry((value) => value + 1)}>
              Erneut laden
            </AppButton>
          )}
        </>
      ) : (
        <>
          <Textarea
            label="Haftverzichtstext"
            hint="Der Text des Vereins oder Verbands wird unverändert in das PDF übernommen."
            rows={8}
            maxLength={12000}
            value={settings.waiverText}
            disabled={busy}
            onChange={(event) =>
              setSettings({ ...settings, waiverText: event.target.value })
            }
          />
          <fieldset disabled={busy}>
            <legend>Stationen auf der Stempelkarte</legend>
            {Object.entries(STATIONS).map(([key, label]) => (
              <Checkbox
                key={key}
                label={label}
                checked={settings.stations.includes(key)}
                onChange={() => toggle('stations', key)}
              />
            ))}
          </fieldset>
          <fieldset disabled={busy}>
            <legend>Felder auf der Stempelkarte</legend>
            {Object.entries(FIELDS).map(([key, label]) => (
              <Checkbox
                key={key}
                label={label}
                checked={settings.fields.includes(key)}
                onChange={() => toggle('fields', key)}
              />
            ))}
          </fieldset>
        </>
      )}
    </FormDialog>
  );
}

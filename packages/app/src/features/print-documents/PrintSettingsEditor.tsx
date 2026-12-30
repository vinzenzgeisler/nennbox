import { useEffect, useRef, useState } from 'react';
import {
  AppView,
  AppGrid,
  AppActions,
  AppButton,
  AppNotice,
  AppSection,
  AppCheckbox,
  AppTextarea,
} from '@nennbox/ui';
import { useSessionPermission } from '../shell/SessionPermissions.js';
import {
  FIELDS,
  STATIONS,
  loadPrintSettings,
  savePrintSettings,
  type PrintSettings,
} from './printApi.js';
import { WaiverModeFields } from './WaiverModeFields.js';

export function PrintSettingsEditor({ eventId }: { eventId: string }) {
  const canEdit = useSessionPermission('event:write');
  return (
    <PrintSettingsForm key={eventId} eventId={eventId} canEdit={canEdit} />
  );
}

function PrintSettingsForm({
  eventId,
  canEdit,
}: {
  eventId: string;
  canEdit: boolean;
}) {
  const [settings, setSettings] = useState<PrintSettings | null>(null);
  const [saved, setSaved] = useState(false);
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
    setSaved(false);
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
    if (!canEdit || !settings || busy || !scope.current) return;
    const signal = scope.current.signal;
    setBusy(true);
    setSaved(false);
    setError('');
    try {
      await savePrintSettings(eventId, settings, signal);
      if (!signal.aborted) setSaved(true);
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
    <AppView>
      <AppSection
        title="Druckeinstellungen"
        description="Texte und Inhalte der Druckunterlagen für diese Veranstaltung."
      >
        {!canEdit && (
          <AppNotice>
            Nur mit Veranstaltungsrechten können Druckeinstellungen geändert
            werden.
          </AppNotice>
        )}
        {error && <AppNotice tone="error">{error}</AppNotice>}
        {saved && (
          <AppNotice tone="success">Druckeinstellungen gespeichert.</AppNotice>
        )}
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
            <AppSection
              appearance="card"
              title="Haftverzicht"
              description="Verfahren und Vereins- oder Verbandstext für das PDF."
            >
              <WaiverModeFields
                value={settings.waiverMode}
                disabled={busy || !canEdit}
                onChange={(waiverMode) => {
                  setSaved(false);
                  setSettings({ ...settings, waiverMode });
                }}
              />
              <AppTextarea
                label="Haftverzichtstext"
                hint="Der Text des Vereins oder Verbands wird unverändert in das PDF übernommen."
                rows={8}
                maxLength={12000}
                value={settings.waiverText}
                disabled={busy || !canEdit}
                onChange={(event) => {
                  setSaved(false);
                  setSettings({ ...settings, waiverText: event.target.value });
                }}
              />
            </AppSection>
            <AppSection
              appearance="card"
              title="Stempelkarte"
              description="Wähle die Stationen und Teilnehmerfelder aus, die gedruckt werden."
            >
              <AppGrid columns="two">
                <fieldset disabled={busy || !canEdit} className="nb-app-stack">
                  <legend>Stationen auf der Stempelkarte</legend>
                  {Object.entries(STATIONS).map(([key, label]) => (
                    <AppCheckbox
                      key={key}
                      label={label}
                      checked={settings.stations.includes(key)}
                      onChange={() => toggle('stations', key)}
                    />
                  ))}
                </fieldset>
                <fieldset disabled={busy || !canEdit} className="nb-app-stack">
                  <legend>Felder auf der Stempelkarte</legend>
                  {Object.entries(FIELDS).map(([key, label]) => (
                    <AppCheckbox
                      key={key}
                      label={label}
                      checked={settings.fields.includes(key)}
                      onChange={() => toggle('fields', key)}
                    />
                  ))}
                </fieldset>
              </AppGrid>
            </AppSection>
          </>
        )}
        {settings && (
          <AppActions>
            <AppButton
              tone="primary"
              disabled={
                !canEdit ||
                busy ||
                !settings ||
                !settings.waiverText.trim() ||
                !settings.fields.length ||
                !settings.stations.length
              }
              onClick={() => void save()}
            >
              {busy ? 'Wird gespeichert …' : 'Druckeinstellungen speichern'}
            </AppButton>
          </AppActions>
        )}
      </AppSection>
    </AppView>
  );
}

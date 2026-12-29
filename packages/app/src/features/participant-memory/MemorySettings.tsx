import { useCallback, useEffect, useState } from 'react';
import type { ParticipantMemoryManagement } from '@nennbox/contracts';
import {
  Button,
  Checkbox,
  Dialog,
  ParticipantCard,
  ParticipantMemoryGrid,
  ParticipantMemoryVehicle,
  Stack,
} from '@nennbox/ui';
import { MemoryAccess } from './MemoryAccess.js';
import { loadMemoryManagement, MemoryError, memoryJson } from './memoryApi.js';

export function MemorySettings({
  locale,
  eventSlug,
  entryId,
  onSelectVehicle,
  onAuthenticated,
  onChanged,
}: {
  locale: 'de' | 'en';
  eventSlug?: string | undefined;
  entryId?: string | undefined;
  onSelectVehicle?: ((id: string) => void) | undefined;
  onAuthenticated?: ((value: boolean) => void) | undefined;
  onChanged?: (() => void) | undefined;
}) {
  const de = locale === 'de';
  const [view, setView] = useState<ParticipantMemoryManagement | null>(null);
  const [phase, setPhase] = useState<'loading' | 'ready' | 'request' | 'error'>(
    'loading',
  );
  const [accepted, setAccepted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const reload = useCallback(
    () =>
      loadMemoryManagement()
        .then((loaded) => {
          setView(loaded);
          onAuthenticated?.(true);
          setAccepted(false);
          setPhase('ready');
        })
        .catch((error: unknown) => {
          setView(null);
          onAuthenticated?.(false);
          setPhase(
            error instanceof MemoryError && error.status === 404
              ? 'request'
              : 'error',
          );
        }),
    [onAuthenticated],
  );
  useEffect(() => {
    void reload();
  }, [reload]);
  const save = async (revoke: boolean) => {
    if (busy || !view || (!revoke && !accepted)) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await memoryJson(
        revoke ? '/consent/revoke' : '/consent',
        revoke ? {} : { wordingVersion: view.consent.wordingVersion },
      );
      setConfirm(false);
      await reload();
      onChanged?.();
      setNotice(
        revoke
          ? de
            ? 'Gespeicherte Angaben gelöscht. Deine bestehenden Nennungen bleiben unverändert.'
            : 'Stored details deleted. Your existing entries are unchanged.'
          : de
            ? 'Einwilligung gespeichert.'
            : 'Consent saved.',
      );
    } catch (error) {
      if (error instanceof MemoryError && error.status === 409) {
        await reload();
        setError(
          de
            ? 'Die Einwilligung ist derzeit nicht verfügbar oder der Wortlaut hat sich geändert. Bitte prüfe den aktuellen Text und bestätige erneut.'
            : 'Consent is currently unavailable or the wording has changed. Please review the current text and confirm again.',
        );
      } else
        setError(
          de
            ? 'Die Änderung konnte nicht gespeichert werden. Bitte versuche es erneut. Es wurde keine erfolgreiche Löschung bestätigt.'
            : 'Could not save this change. Please try again. No successful deletion was confirmed.',
        );
    } finally {
      setBusy(false);
    }
  };
  if (phase === 'loading')
    return (
      <p role="status">
        {de
          ? 'Gespeicherte Angaben werden geladen …'
          : 'Loading stored details …'}
      </p>
    );
  if (phase === 'request') return <MemoryAccess locale={locale} />;
  if (phase === 'error' || !view)
    return (
      <ParticipantCard title={de ? 'Gespeicherte Angaben' : 'Stored details'}>
        <Stack gap={4}>
          <p role="alert">
            {de
              ? 'Die Angaben konnten nicht geladen werden.'
              : 'Could not load stored details.'}
          </p>
          <Button variant="secondary" onClick={() => void reload()}>
            {de ? 'Erneut versuchen' : 'Try again'}
          </Button>
        </Stack>
      </ParticipantCard>
    );
  const select = (id: string) => {
    if (onSelectVehicle) onSelectVehicle(id);
    else if (eventSlug) {
      const params = new URLSearchParams({ event: eventSlug, vehicle: id });
      if (entryId) params.set('entry', entryId);
      location.assign(`/participant-memory?${params}`);
    }
  };
  return (
    <Stack gap={6}>
      {notice && <p role="status">{notice}</p>}
      {error && <p role="alert">{error}</p>}
      <ParticipantMemoryGrid>
        <ParticipantCard title={de ? 'Meine Fahrzeuge' : 'My vehicles'}>
          {view.vehicles.length ? (
            view.vehicles.map((vehicle) => (
              <ParticipantMemoryVehicle key={vehicle.id} {...vehicle}>
                {(eventSlug || onSelectVehicle) && (
                  <Button
                    variant="secondary"
                    disabled={busy}
                    onClick={() => select(vehicle.id)}
                  >
                    {de
                      ? 'Für neue Nennung auswählen'
                      : 'Choose for a new entry'}
                  </Button>
                )}
              </ParticipantMemoryVehicle>
            ))
          ) : (
            <p>
              {de
                ? 'Noch keine Fahrzeuge gespeichert. Mit deiner freiwilligen Einwilligung können eigene Angaben aus bestätigten Nennungen für das nächste Mal gespeichert werden.'
                : 'No vehicles stored yet. With your optional consent, your own details from confirmed entries can be remembered for next time.'}
            </p>
          )}
          <p>
            {de
              ? 'Angaben beim Übernehmen bearbeiten. Bestehende Nennungen ändern sich nicht.'
              : 'Review details when reusing them. Existing entries are not changed.'}
          </p>
        </ParticipantCard>
        <ParticipantCard
          title={de ? 'Für nächstes Mal merken' : 'Remember for next time'}
        >
          <Stack gap={4}>
            <p>{view.consent.terms[locale]}</p>
            <p>
              {de
                ? `Aufbewahrung: ${view.retentionDays} Tage seit letzter Nutzung. Der Verein legt die Frist fest.`
                : `Retention: ${view.retentionDays} days since last use. The club sets this period.`}
            </p>
            {view.consent.granted ? (
              <p>
                {de ? 'Eingewilligt' : 'Consent granted'}
                {view.consent.grantedAt
                  ? ` · ${new Intl.DateTimeFormat(locale, { dateStyle: 'medium' }).format(new Date(view.consent.grantedAt))}`
                  : ''}
              </p>
            ) : (
              <>
                <Checkbox
                  label={
                    de
                      ? 'Ich willige freiwillig in die Wiederverwendung ein.'
                      : 'I voluntarily consent to reuse.'
                  }
                  checked={accepted}
                  disabled={busy}
                  onChange={(event) => setAccepted(event.target.checked)}
                />
                <Button
                  disabled={busy || !accepted}
                  onClick={() => void save(false)}
                >
                  {de ? 'Einwilligung speichern' : 'Save consent'}
                </Button>
              </>
            )}
            <p>
              {de
                ? 'Eigener Zweck, unabhängig von deiner aktuellen Nennung. Keine Gesundheitsdaten und keine Angaben anderer Personen. Andere Vereine haben keinen Zugriff.'
                : 'A separate purpose, independent of your current entry. No health data or other people’s details. Other clubs have no access.'}
            </p>
          </Stack>
        </ParticipantCard>
        {view.consent.granted && (
          <ParticipantCard
            title={de ? 'Einwilligung verwalten' : 'Manage consent'}
          >
            <Stack gap={4}>
              <p>
                {de
                  ? 'Du kannst deine gespeicherten Angaben jederzeit löschen und die Einwilligung widerrufen. Bestehende Nennungen, Unterlagen und gesetzlich aufzubewahrende Daten sind davon nicht betroffen.'
                  : 'You can delete stored details and withdraw consent at any time. Existing entries, documents and legally retained records are unaffected.'}
              </p>
              <Button
                variant="secondary"
                disabled={busy}
                onClick={() => setConfirm(true)}
              >
                {de ? 'Gespeicherte Angaben löschen' : 'Delete stored details'}
              </Button>
            </Stack>
          </ParticipantCard>
        )}
      </ParticipantMemoryGrid>
      <Dialog
        appearance="participant"
        open={confirm}
        title={de ? 'Gespeicherte Angaben löschen?' : 'Delete stored details?'}
        closeLabel={de ? 'Schließen' : 'Close'}
        onClose={() => {
          if (!busy) setConfirm(false);
        }}
        actions={
          <>
            <Button
              variant="secondary"
              disabled={busy}
              onClick={() => setConfirm(false)}
            >
              {de ? 'Abbrechen' : 'Cancel'}
            </Button>
            <Button disabled={busy} onClick={() => void save(true)}>
              {de ? 'Löschen und widerrufen' : 'Delete and withdraw'}
            </Button>
          </>
        }
      >
        <p>
          {de
            ? 'Fahrer- und Fahrzeugdaten sowie Unterlagenverweise im Gedächtnis dieses Vereins werden gelöscht; deine Einwilligung wird widerrufen. Bestehende Nennungen bleiben unverändert.'
            : 'Driver and vehicle details and document references in this club’s memory will be deleted and your consent withdrawn. Existing entries are unchanged.'}
        </p>
      </Dialog>
    </Stack>
  );
}

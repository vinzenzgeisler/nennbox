import { useEffect, useRef, useState } from 'react';
import { AppButton, AppSection, AppNotice, AppDialog } from '@nennbox/ui';
import { request, type SetupEvent } from './eventSetupApi.js';
import { EventResponse } from '@nennbox/contracts';

const labels: Record<SetupEvent['status'], string> = {
  draft: 'Entwurf',
  open: 'Nennung geöffnet',
  closed: 'Nennung geschlossen',
  completed: 'Veranstaltung abgeschlossen',
  archived: 'Archiviert',
};

export function EventLifecycle({
  eventId,
  status,
  disabled,
  onChanged,
}: {
  eventId: string;
  status: SetupEvent['status'];
  disabled: boolean;
  onChanged: (event: SetupEvent) => void;
}) {
  const active = useRef(true);
  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
    };
  }, []);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [confirmFinish, setConfirmFinish] = useState(false);
  async function transition(next: 'closed' | 'completed') {
    if (disabled || busy) return;
    setBusy(true);
    setError('');
    try {
      const event = await request(
        `/admin/events/${encodeURIComponent(eventId)}/transitions`,
        EventResponse,
        {
          method: 'POST',
          body: JSON.stringify({ status: next }),
        },
      );
      if (active.current) {
        setConfirmFinish(false);
        onChanged(event);
      }
    } catch (error) {
      setError(
        error instanceof Error
          ? error.message
          : 'Status konnte nicht geändert werden.',
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <AppSection title="Lebenszyklus">
      <p role="status">{labels[status]}</p>
      {status === 'open' && (
        <AppButton
          type="button"
          tone="secondary"
          disabled={disabled || busy}
          onClick={() => void transition('closed')}
        >
          Nennung jetzt schließen
        </AppButton>
      )}
      {status === 'closed' && (
        <>
          <p>
            Zum Wiederöffnen den Nennzeitraum prüfen und „Speichern und Nennung
            wieder öffnen“ wählen. Abschließen beendet die Veranstaltung
            endgültig; die Nennungen bleiben lesbar. Archivieren ist hier nicht
            verfügbar.
          </p>
          <AppButton
            type="button"
            tone="secondary"
            disabled={disabled || busy}
            onClick={() => setConfirmFinish(true)}
          >
            Veranstaltung abschließen
          </AppButton>
        </>
      )}
      {confirmFinish && status === 'closed' && (
        <AppDialog
          open={true}
          title="Veranstaltung endgültig abschließen?"
          closeLabel="Dialog schließen"
          onClose={() => {
            if (!busy) setConfirmFinish(false);
          }}
          actions={
            <>
              <AppButton
                tone="secondary"
                disabled={busy}
                onClick={() => setConfirmFinish(false)}
              >
                Abbrechen
              </AppButton>
              <AppButton
                tone="danger"
                disabled={disabled || busy}
                onClick={() => void transition('completed')}
              >
                Endgültig abschließen
              </AppButton>
            </>
          }
        >
          <p>
            Die Veranstaltung kann danach nicht wieder geöffnet werden. Die
            Nennungen bleiben lesbar.
          </p>
          {error && <AppNotice tone="error">{error}</AppNotice>}
        </AppDialog>
      )}
      {!confirmFinish && error && <AppNotice tone="error">{error}</AppNotice>}
    </AppSection>
  );
}

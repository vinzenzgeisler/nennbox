import { useEffect, useRef, useState } from 'react';
import { AppButton, AppSection, AppNotice } from '@nennbox/ui';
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
  async function transition(next: 'closed' | 'completed') {
    if (busy) return;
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
      if (active.current) onChanged(event);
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
            endgültig; die Nennungen bleiben lesbar. Archivieren ist ein
            separater Schritt.
          </p>
          <AppButton
            type="button"
            tone="secondary"
            disabled={disabled || busy}
            onClick={() => void transition('completed')}
          >
            Veranstaltung abschließen
          </AppButton>
        </>
      )}
      {error && <AppNotice tone="error">{error}</AppNotice>}
    </AppSection>
  );
}

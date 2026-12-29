import { useEffect, useRef, useState } from 'react';
import {
  AppButton,
  AppSection,
  AppNotice,
  AppDialog,
  AppValueRow,
} from '@nennbox/ui';
import { request, type SetupEvent } from './eventSetupApi.js';
import { EventRetention } from './EventRetention.js';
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
  eventName,
  onDeleted,
  onNewEvent,
  status,
  disabled,
  onChanged,
}: {
  eventId: string;
  eventName?: string;
  onDeleted?: (() => void) | undefined;
  onNewEvent?: () => void;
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
  async function transition(next: 'closed' | 'completed' | 'archived') {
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
    <>
      <AppSection appearance="card" title="Lebenszyklus">
        <AppValueRow label="Veranstaltungsstatus">
          <span role="status">{labels[status]}</span>
        </AppValueRow>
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
              Zum Wiederöffnen den Nennzeitraum prüfen und „Speichern und
              Nennung wieder öffnen“ wählen. Abschließen beendet die
              Veranstaltung endgültig; die Nennungen bleiben lesbar. Danach kann
              die Veranstaltung archiviert werden.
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
        {status === 'completed' && (
          <>
            <p>
              Die Veranstaltung ist abgeschlossen. Archivierte Veranstaltungen
              bleiben lesbar und können nicht mehr bearbeitet werden.
            </p>
            <AppButton
              tone="secondary"
              disabled={disabled || busy}
              onClick={() => void transition('archived')}
            >
              Veranstaltung archivieren
            </AppButton>
          </>
        )}
        {status === 'archived' && (
          <p>Diese Veranstaltung ist archiviert und schreibgeschützt.</p>
        )}
        {(status === 'completed' || status === 'archived') && onNewEvent && (
          <AppButton
            tone="secondary"
            disabled={disabled || busy}
            onClick={onNewEvent}
            className="nb-event-template-action"
          >
            Als Vorlage für neue Veranstaltung verwenden
          </AppButton>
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
      {eventName && (status === 'completed' || status === 'archived') && (
        <EventRetention
          key={eventId}
          eventId={eventId}
          eventName={eventName}
          onDeleted={onDeleted}
          archived={status === 'archived'}
          disabled={disabled || busy}
        />
      )}
    </>
  );
}

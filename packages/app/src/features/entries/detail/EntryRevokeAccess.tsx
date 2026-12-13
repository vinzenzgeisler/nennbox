import { useState } from 'react';
import { AppNotice, Button, DetailNote, FormActions } from '@nennbox/ui';
import type { Outcome } from '../AdminEntriesModel.js';

/**
 * Two-step revoke of every personal mail link and session of a registration
 * (#291). Revoked people request a fresh link through the portal if needed.
 */
export function EntryRevokeAccess({
  busy,
  onRevokeAccess,
}: {
  busy: boolean;
  onRevokeAccess: () => Promise<Outcome>;
}) {
  const [confirm, setConfirm] = useState(false);
  const [error, setError] = useState('');
  return (
    <FormActions>
      {confirm ? (
        <>
          <DetailNote>
            Alle persönlichen Mail-Links und Anmeldungen dieser Nennung werden
            unwiderruflich deaktiviert. Betroffene erhalten bei Bedarf über
            „Link anfordern“ einen neuen Zugang.
          </DetailNote>
          <Button
            size={40}
            disabled={busy}
            onClick={() => {
              setError('');
              void onRevokeAccess().then((result) => {
                setConfirm(false);
                if (!result.ok) setError(result.message);
              });
            }}
          >
            Zugänge widerrufen
          </Button>
          <Button
            variant="secondary"
            size={40}
            disabled={busy}
            onClick={() => setConfirm(false)}
          >
            Abbrechen
          </Button>
          {error && <AppNotice tone="error">{error}</AppNotice>}
        </>
      ) : (
        <Button
          variant="secondary"
          size={40}
          disabled={busy}
          onClick={() => setConfirm(true)}
        >
          Zugänge widerrufen …
        </Button>
      )}
    </FormActions>
  );
}

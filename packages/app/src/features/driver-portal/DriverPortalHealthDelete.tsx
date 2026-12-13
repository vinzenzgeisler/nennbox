import { useState } from 'react';
import { Button, Dialog } from '@nennbox/ui';
import type { Entry, View, PortalChangeActions } from './driverPortalTypes.js';
import { usePortalLocale } from './PortalLocale.js';

/** Erasure is independent of change rights, consent and archive write access. */
export function DriverPortalHealthDelete({
  entry,
  view,
  working,
  actions,
  onDeleted,
}: {
  entry: Entry;
  view: View;
  working: boolean;
  actions: PortalChangeActions;
  onDeleted: () => void;
}) {
  const { t } = usePortalLocale();
  const [confirmDelete, setConfirmDelete] = useState(false);
  return (
    <>
      <section aria-label={t.healthData}>
        <h3>{t.healthData}</h3>
        <p>
          {view.healthConsent === true ? t.healthConsent : t.healthNoConsent}
        </p>
        <Button
          variant="text"
          disabled={working}
          onClick={() => setConfirmDelete(true)}
        >
          {t.deleteHealth}
        </Button>
      </section>
      <Dialog
        open={confirmDelete}
        title={t.deleteHealthTitle}
        closeLabel={t.close}
        onClose={() => setConfirmDelete(false)}
        actions={
          <>
            <Button
              variant="secondary"
              disabled={working}
              onClick={() => setConfirmDelete(false)}
            >
              {t.keep}
            </Button>
            <Button
              disabled={working}
              onClick={() => {
                void actions.deleteHealth(entry.id).then((deleted) => {
                  if (deleted) {
                    onDeleted();
                    setConfirmDelete(false);
                  }
                });
              }}
            >
              {t.confirmDeleteHealth}
            </Button>
          </>
        }
      >
        <p>{t.deleteHealthDescription}</p>
      </Dialog>
    </>
  );
}

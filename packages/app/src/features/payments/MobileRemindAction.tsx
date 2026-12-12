import { useState } from 'react';
import { AppButton, BottomSheet, DetailActionBar } from '@nennbox/ui';

/** Phone main action of the overdue filter: it asks once before reminder e-mails go out. */
export function MobileRemindAction({
  count,
  busy,
  onConfirm,
}: {
  count: number;
  busy: boolean;
  onConfirm: () => void;
}) {
  const [asking, setAsking] = useState(false);
  return (
    <>
      <DetailActionBar label="Überfällige Posten">
        <AppButton
          tone="primary"
          disabled={busy}
          onClick={() => setAsking(true)}
        >
          Überfällige erinnern
        </AppButton>
      </DetailActionBar>
      <BottomSheet
        open={asking}
        title="Überfällige erinnern?"
        closeLabel="Schließen"
        onClose={() => setAsking(false)}
        footer={
          <>
            <AppButton
              tone="primary"
              disabled={busy}
              onClick={() => {
                setAsking(false);
                onConfirm();
              }}
            >
              Erinnerungen senden
            </AppButton>
            <AppButton tone="ghost" onClick={() => setAsking(false)}>
              Abbrechen
            </AppButton>
          </>
        }
      >
        <p>
          Die Zahler der {count} angezeigten überfälligen Rechnungen bekommen
          eine Erinnerung per E-Mail. Wer schon erinnert wurde, wird
          übersprungen.
        </p>
      </BottomSheet>
    </>
  );
}

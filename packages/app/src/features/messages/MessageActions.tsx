import { useState } from 'react';
import {
  AppActions,
  AppButton,
  BottomSheet,
  DetailActionBar,
  SheetOptions,
  useCompactTouch,
} from '@nennbox/ui';

/**
 * Send, discard and the two quick campaigns. On the page they are a row of buttons; on a phone
 * "Nachricht senden" sits in the bar above the tab bar and the rest in the "Weitere Aktionen" sheet.
 */
export function MessageActions({
  busy,
  uploading,
  canSend,
  verificationUnavailable,
  paymentUnavailable,
  onDiscard,
  onSend,
  onResendVerification,
  onRemindPayments,
}: {
  busy: boolean;
  uploading: boolean;
  canSend: boolean;
  verificationUnavailable: boolean;
  paymentUnavailable: boolean;
  onDiscard: () => void;
  onSend: () => void;
  onResendVerification: () => void;
  onRemindPayments: () => void;
}) {
  const compact = useCompactTouch();
  const [more, setMore] = useState(false);
  if (compact)
    return (
      <>
        <DetailActionBar label="Aktionen zur Nachricht">
          <AppButton tone="primary" disabled={!canSend} onClick={onSend}>
            Nachricht senden
          </AppButton>
          <AppButton tone="secondary" onClick={() => setMore(true)}>
            Weitere Aktionen
          </AppButton>
        </DetailActionBar>
        <BottomSheet
          open={more}
          title="Weitere Aktionen"
          closeLabel="Schließen"
          onClose={() => setMore(false)}
        >
          <SheetOptions
            mode="action"
            label="Weitere Aktionen"
            options={[
              {
                key: 'discard',
                label: 'Entwurf verwerfen',
                disabled: busy || uploading,
              },
              {
                key: 'verify',
                label: 'Verifizierung erneut senden',
                disabled: busy || verificationUnavailable,
              },
              {
                key: 'remind',
                label: 'Offene Zahlungen erinnern',
                disabled: busy || paymentUnavailable,
              },
            ]}
            onChoose={(key) => {
              setMore(false);
              if (key === 'discard') onDiscard();
              else if (key === 'verify') onResendVerification();
              else onRemindPayments();
            }}
          />
        </BottomSheet>
      </>
    );
  return (
    <AppActions>
      <AppButton tone="ghost" disabled={busy || uploading} onClick={onDiscard}>
        Entwurf verwerfen
      </AppButton>
      <AppButton tone="primary" disabled={!canSend} onClick={onSend}>
        Nachricht senden
      </AppButton>
      <AppButton
        tone="secondary"
        disabled={busy || verificationUnavailable}
        onClick={onResendVerification}
      >
        Verifizierung erneut senden
      </AppButton>
      <AppButton
        tone="secondary"
        disabled={busy || paymentUnavailable}
        onClick={onRemindPayments}
      >
        Offene Zahlungen erinnern
      </AppButton>
    </AppActions>
  );
}

import type { ReactNode } from 'react';
import {
  AppButton,
  AppDialog,
  BottomSheet,
  useCompactTouch,
} from '@nennbox/ui';

/** Shared cash workflow: desktop dialog, thumb-accessible sheet on phones. */
export function CashDialog({
  title,
  children,
  onClose,
  confirmLabel,
  onConfirm,
  disabled = false,
  busy = false,
  error,
}: {
  title: string;
  children: ReactNode;
  onClose: () => void;
  confirmLabel?: string;
  onConfirm?: () => void;
  disabled?: boolean;
  busy?: boolean;
  error?: string | undefined;
}) {
  const compact = useCompactTouch();
  const close = () => {
    if (!busy) onClose();
  };
  const actions = (
    <div className="nb-cash-dialog-actions">
      <AppButton disabled={busy} onClick={close}>
        Schließen
      </AppButton>
      {confirmLabel && (
        <AppButton
          tone="primary"
          disabled={busy || disabled}
          onClick={onConfirm}
        >
          {busy ? 'Bitte warten …' : confirmLabel}
        </AppButton>
      )}
    </div>
  );
  const body = (
    <div className="nb-cash-fields">
      {children}
      {error && <p role="alert">{error}</p>}
    </div>
  );
  return compact ? (
    <BottomSheet
      open
      title={title}
      closeLabel="Schließen"
      onClose={close}
      footer={actions}
    >
      {body}
    </BottomSheet>
  ) : (
    <AppDialog
      open
      title={title}
      closeLabel="Schließen"
      onClose={close}
      actions={actions}
    >
      {body}
    </AppDialog>
  );
}

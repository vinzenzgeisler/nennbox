import type { ReactNode } from 'react';
import { Dialog } from '../dialog/Dialog.js';
import { BottomSheet } from '../bottom-sheet/BottomSheet.js';

/**
 * A dialog that collects a few inputs and confirms them; no reason is asked.
 * Without `confirmLabel` it only informs and offers to close, for results such as a created link.
 */
export function FormDialog({
  open,
  sheet = false,
  title,
  message,
  confirmLabel,
  cancelLabel,
  closeLabel,
  busy = false,
  error,
  confirmDisabled = false,
  onConfirm,
  onClose,
  children,
}: {
  open: boolean;
  /** Opt into the existing phone sheet, including its Back entry. */
  sheet?: boolean;
  title: string;
  message?: ReactNode;
  confirmLabel?: string | undefined;
  cancelLabel: string;
  closeLabel: string;
  busy?: boolean;
  error?: string | undefined;
  confirmDisabled?: boolean;
  onConfirm?: () => void;
  onClose: () => void;
  children?: ReactNode;
}) {
  const actions = (
    <>
      <button type="button" onClick={onClose}>
        {cancelLabel}
      </button>
      {confirmLabel && (
        <button
          type="button"
          className="nb-confirm-primary"
          disabled={busy || confirmDisabled}
          onClick={onConfirm}
        >
          {confirmLabel}
        </button>
      )}
    </>
  );
  const content = (
    <div className="nb-reason-body">
      {message && <p>{message}</p>}
      {children}
      {error && (
        <p role="alert" className="nb-reason-error">
          {error}
        </p>
      )}
    </div>
  );
  return sheet ? (
    <BottomSheet
      open={open}
      title={title}
      closeLabel={closeLabel}
      onClose={onClose}
      footer={<div className="nb-sheet-actions">{actions}</div>}
    >
      {content}
    </BottomSheet>
  ) : (
    <Dialog
      open={open}
      title={title}
      closeLabel={closeLabel}
      onClose={onClose}
      actions={actions}
    >
      {content}
    </Dialog>
  );
}

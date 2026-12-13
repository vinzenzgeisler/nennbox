import { useState } from 'react';
import { AppButton, BottomSheet, SheetAction } from '@nennbox/ui';
import type { PasskeySummary } from '../../passkeys.js';
import type { SecurityCopy } from './security-copy.js';

export function PasskeyActions({
  passkey,
  copy,
  busy,
  onRename,
  onRemove,
}: {
  passkey: PasskeySummary;
  copy: SecurityCopy;
  busy: boolean;
  onRename: () => void;
  onRemove: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const close = () => {
    setOpen(false);
    setConfirming(false);
  };
  const confirmation = (
    <div className="nb-security-confirm" role="alert">
      <span>{copy.removeConfirm}</span>
      <span className="nb-security-actions">
        <AppButton
          tone="ghost"
          disabled={busy}
          onClick={() => setConfirming(false)}
        >
          {copy.cancel}
        </AppButton>
        <AppButton tone="danger" disabled={busy} onClick={onRemove}>
          {copy.remove}
        </AppButton>
      </span>
    </div>
  );
  return (
    <>
      <div className="nb-security-desktop-actions">
        {confirming ? (
          confirmation
        ) : (
          <div className="nb-security-actions">
            <AppButton tone="ghost" disabled={busy} onClick={onRename}>
              {copy.rename}
            </AppButton>
            <AppButton
              tone="danger"
              disabled={busy}
              onClick={() => setConfirming(true)}
            >
              {copy.remove}
            </AppButton>
          </div>
        )}
      </div>
      <div className="nb-security-mobile-actions">
        <SheetAction
          label={copy.actions}
          chevron
          haspopup
          onClick={() => {
            setConfirming(false);
            setOpen(true);
          }}
        />
      </div>
      <BottomSheet
        open={open}
        title={passkey.name}
        closeLabel={copy.cancel}
        onClose={close}
      >
        {confirming ? (
          confirmation
        ) : (
          <div
            className="nb-sheet-options"
            role="group"
            aria-label={copy.actions}
          >
            <SheetAction
              label={copy.rename}
              onClick={() => {
                close();
                onRename();
              }}
            />
            <SheetAction
              label={copy.remove}
              danger
              onClick={() => setConfirming(true)}
            />
          </div>
        )}
      </BottomSheet>
    </>
  );
}

import { Dialog } from '@nennbox/ui';
import type { AuthLocale } from '../../auth.js';
import { securityCopy } from './security-copy.js';
import { SecuritySettings } from './SecuritySettings.js';

export function SecurityDialog({
  open,
  locale,
  onClose,
}: {
  open: boolean;
  locale: AuthLocale;
  onClose: () => void;
}) {
  if (!open) return null;
  const copy = securityCopy[locale];
  return (
    <Dialog
      appearance="app"
      open={open}
      title={copy.title}
      closeLabel={copy.cancel}
      onClose={onClose}
    >
      {open && <SecuritySettings locale={locale} />}
    </Dialog>
  );
}

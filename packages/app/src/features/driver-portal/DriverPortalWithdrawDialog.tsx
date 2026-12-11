import { Button, Dialog } from '@nennbox/ui';
import { portalTranslations } from './portalTranslations.js';
import { usePortalLocale } from './PortalLocale.js';

export function DriverPortalWithdrawDialog({
  withdrawId,
  working,
  onCancel,
  onConfirm,
}: {
  withdrawId: string | null;
  working: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const { locale } = usePortalLocale();
  const t = portalTranslations[locale];
  return (
    <Dialog
      open={!!withdrawId}
      title={t.withdrawTitle}
      closeLabel={t.close}
      onClose={onCancel}
      actions={
        <>
          <Button variant="secondary" onClick={onCancel}>
            {t.keep}
          </Button>
          <Button variant="primary" disabled={working} onClick={onConfirm}>
            {t.confirmWithdraw}
          </Button>
        </>
      }
    >
      <p>{t.withdrawHint}</p>
    </Dialog>
  );
}

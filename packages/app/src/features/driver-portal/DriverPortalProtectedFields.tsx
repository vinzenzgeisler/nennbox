import type { ChangeRightKey } from '@nennbox/contracts';
import { Button, FormSection } from '@nennbox/ui';
import { usePortalLocale } from './PortalLocale.js';

/**
 * Identifying details (birth date, address, phone, licence number) stay hidden
 * without a step-up (#291): the server sends only their names, never a value.
 */
export function DriverPortalProtectedFields({
  fields,
  working,
  onUnlock,
}: {
  fields: ChangeRightKey[];
  working: boolean;
  onUnlock?: (() => void) | undefined;
}) {
  const { t } = usePortalLocale();
  if (fields.length === 0) return null;
  return (
    <FormSection
      title={t.protectedDetails}
      variant="registration"
      description={t.protectedDetailsHint}
    >
      <ul className="driver-portal-protected">
        {fields.map((key) => (
          <li key={key}>
            <span>{t.fieldLabels[key]}</span>
            <span aria-hidden="true">••••••</span>
          </li>
        ))}
      </ul>
      {onUnlock && (
        <Button variant="secondary" disabled={working} onClick={onUnlock}>
          {t.showProtected}
        </Button>
      )}
    </FormSection>
  );
}

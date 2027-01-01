import { AppCheckbox } from '@nennbox/ui';
import type { AuthLocale } from '../../auth.js';
import { sessionLifetimeCopy } from '../security/session-lifetime-copy.js';

export function RememberDevice({
  locale,
  checked,
  disabled,
  onChange,
}: {
  locale: AuthLocale;
  checked: boolean;
  disabled: boolean;
  onChange: (value: boolean) => void;
}) {
  return (
    <AppCheckbox
      name="rememberMe"
      label={sessionLifetimeCopy[locale].messages.remember}
      checked={checked}
      disabled={disabled}
      onChange={(event) => onChange(event.target.checked)}
    />
  );
}

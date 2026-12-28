import {
  BLOOD_GROUPS,
  type ChangeRightKey,
  type ChangeValue,
} from '@nennbox/contracts';
import { Field, FormGrid, FieldTextarea, FormSection } from '@nennbox/ui';
import {
  CountryField,
  SelectField,
} from '../../shared/registration-fields/index.js';
import { usePortalLocale } from './PortalLocale.js';
import { numericFields } from './portalChangeFields.js';
import {
  portalDistinctFieldError,
  type portalDistinctErrors,
} from './portalDistinctErrors.js';

export function DriverPortalChangeField({
  fieldKey: key,
  value,
  right,
  disabled,
  error,
  distinctErrors,
  relevantChange,
  fields,
  update,
}: {
  fieldKey: ChangeRightKey;
  value: ChangeValue;
  right: 'free' | 'approval' | 'locked';
  disabled: boolean;
  error?: string | undefined;
  distinctErrors: ReturnType<typeof portalDistinctErrors>;
  relevantChange: boolean;
  fields: ChangeRightKey[];
  update: (key: ChangeRightKey, value: ChangeValue) => void;
}) {
  const { t, locale } = usePortalLocale();
  const label =
    key === 'country'
      ? locale === 'de'
        ? 'Land / Herkunft'
        : 'Country / origin'
      : t.fieldLabels[key];
  const hint = `${t.rightLabels[right]} · ${right === 'approval' ? t.approvalHint : right === 'locked' ? t.lockedHint : t.freeHint}`;
  const props = { disabled, hint, ...(error ? { error } : {}) };
  if (key === 'emergencyContact') {
    const contact =
      typeof value === 'object' && value ? value : { name: null, phone: null };
    return (
      <FormSection title={label} variant="registration" disabled={disabled}>
        <FormGrid variant="registration">
          <Field
            label={t.emergencyName}
            value={contact.name ?? ''}
            {...(error || (relevantChange && distinctErrors.emergencyName)
              ? { error: error || distinctErrors.emergencyName! }
              : {})}
            onChange={(event) =>
              update(key, { ...contact, name: event.target.value || null })
            }
          />
          <Field
            label={t.emergencyPhone}
            type="tel"
            value={contact.phone ?? ''}
            {...(error || (relevantChange && distinctErrors.emergencyPhone)
              ? { error: error || distinctErrors.emergencyPhone! }
              : {})}
            onChange={(event) =>
              update(key, { ...contact, phone: event.target.value || null })
            }
          />
        </FormGrid>
        <small>{hint}</small>
      </FormSection>
    );
  }
  if (key === 'country')
    return (
      <CountryField
        label={label}
        {...props}
        autoComplete="country"
        value={String(value ?? '')}
        onChange={(event) => update(key, event.target.value || null)}
      />
    );
  if (key === 'bloodGroup')
    return (
      <SelectField
        label={label}
        {...props}
        value={String(value ?? '')}
        onChange={(event) => update(key, event.target.value || null)}
      >
        <option value="">{t.notGiven}</option>
        {BLOOD_GROUPS.map((group) => (
          <option key={group} value={group}>
            {group}
          </option>
        ))}
      </SelectField>
    );
  if (key === 'history')
    return (
      <FieldTextarea
        label={label}
        {...props}
        readOnly={right === 'locked'}
        value={String(value ?? '')}
        onChange={(event) => update(key, event.target.value || null)}
      />
    );
  return (
    <Field
      label={label}
      {...props}
      readOnly={right === 'locked'}
      {...portalDistinctFieldError(key, distinctErrors, relevantChange, fields)}
      value={String(value ?? '')}
      type={
        numericFields.has(key)
          ? 'number'
          : key === 'dateOfBirth'
            ? 'date'
            : key === 'phone'
              ? 'tel'
              : 'text'
      }
      onChange={(event) =>
        update(
          key,
          event.target.value === ''
            ? null
            : numericFields.has(key)
              ? Number(event.target.value)
              : event.target.value,
        )
      }
    />
  );
}

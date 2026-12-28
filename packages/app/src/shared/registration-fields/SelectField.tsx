import { RegistrationNotice } from '@nennbox/ui';
import { SelectField as UISelectField } from '@nennbox/ui';
import type { ComponentProps } from 'react';
import { useOptionalLabel } from './RegistrationFieldsProvider.js';
import { useFieldValidation } from './useFieldValidation.js';

export type SelectFieldProps = ComponentProps<typeof UISelectField> & {
  hint?: string;
  error?: string;
};

export function SelectField({
  label,
  hint,
  error: externalError,
  ...props
}: SelectFieldProps) {
  const { id, containerRef, error, validateInput } = useFieldValidation(
    props.id,
    externalError,
  );
  const displayLabel = useOptionalLabel(label, props.required);
  const description =
    [
      props['aria-describedby'],
      error ? `${id}-error` : hint ? `${id}-hint` : undefined,
    ]
      .filter(Boolean)
      .join(' ') || undefined;
  return (
    <div
      onInput={validateInput}
      onChange={validateInput}
      ref={containerRef}
      className="registration-field nb-field"
    >
      <UISelectField
        {...props}
        id={id}
        label={displayLabel}
        aria-label={props['aria-label'] ?? label}
        aria-invalid={!!error || undefined}
        aria-describedby={description}
      />
      {hint && !error && (
        <RegistrationNotice variant="field" id={`${id}-hint`}>
          {hint}
        </RegistrationNotice>
      )}
      {error && (
        <RegistrationNotice
          variant="field"
          tone="error"
          className="nb-error"
          id={`${id}-error`}
        >
          {error}
        </RegistrationNotice>
      )}
    </div>
  );
}

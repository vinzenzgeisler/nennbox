import { Field as UIField } from '@nennbox/ui';
import type { ComponentProps } from 'react';
import { useOptionalLabel } from './RegistrationFieldsProvider.js';
import { useFieldValidation } from './useFieldValidation.js';

export type FieldProps = ComponentProps<typeof UIField>;

export function Field({ label, error: externalError, ...props }: FieldProps) {
  const { id, containerRef, error, validateInput } = useFieldValidation(
    props.id,
    externalError,
  );
  const displayLabel = useOptionalLabel(label, props.required);
  return (
    <div
      onInput={validateInput}
      onChange={validateInput}
      ref={containerRef}
      className="registration-field"
    >
      <UIField
        {...props}
        id={id}
        label={displayLabel}
        aria-label={props['aria-label'] ?? label}
        {...(error ? { error } : {})}
      />
    </div>
  );
}

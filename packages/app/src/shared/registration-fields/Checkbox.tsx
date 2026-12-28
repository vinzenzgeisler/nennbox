import { RegistrationNotice } from '@nennbox/ui';
import { Checkbox as UICheckbox } from '@nennbox/ui';
import type { ComponentProps } from 'react';
import { useOptionalLabel } from './RegistrationFieldsProvider.js';
import { useFieldValidation } from './useFieldValidation.js';

export type CheckboxProps = ComponentProps<typeof UICheckbox> & {
  hint?: string;
  error?: string;
};

export function Checkbox({
  label,
  hint,
  error: externalError,
  ...props
}: CheckboxProps) {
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
      className="registration-field"
    >
      <UICheckbox
        {...props}
        id={id}
        label={displayLabel}
        aria-required={props.required || props['aria-required'] || undefined}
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

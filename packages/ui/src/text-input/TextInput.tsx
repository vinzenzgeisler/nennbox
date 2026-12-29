import React, { useContext, useId } from 'react';
import { SetupFormContext } from '../setup-wizard/SetupFormContext.js';
export type TextInputProps = React.InputHTMLAttributes<HTMLInputElement> & {
  label: string;
  hint?: string | undefined;
  error?: string | undefined;
};
export function TextInput({
  label,
  hint,
  error,
  id,
  ...props
}: TextInputProps) {
  const generated = useId();
  const app = useContext(SetupFormContext);
  const inputId = id ?? `text-${generated}`;
  const describedBy = error
    ? `${inputId}-error`
    : hint
      ? `${inputId}-hint`
      : undefined;
  return (
    <label className={app ? 'nb-app-input' : 'nb-text-input'} htmlFor={inputId}>
      <span>{label}</span>
      <input
        {...props}
        className={
          app ? `nb-app-field ${props.className ?? ''}` : props.className
        }
        id={inputId}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy}
      />
      {hint && !error && <small id={`${inputId}-hint`}>{hint}</small>}
      {error && (
        <small className="nb-field-error" id={`${inputId}-error`}>
          {error}
        </small>
      )}
    </label>
  );
}

import { FieldFeedback } from '../field/FieldFeedback.js';
import React, { useContext, useId } from 'react';
import { SetupFormContext } from '../setup-wizard/SetupFormContext.js';
export type TextareaProps =
  React.TextareaHTMLAttributes<HTMLTextAreaElement> & {
    label: string;
    hint?: string | undefined;
    error?: string | undefined;
  };
export function Textarea({ label, hint, error, id, ...props }: TextareaProps) {
  const generated = useId();
  const app = useContext(SetupFormContext);
  const controlId = id ?? `textarea-${generated}`;
  return (
    <label className={app ? 'nb-app-input' : 'nb-textarea'} htmlFor={controlId}>
      <span>{label}</span>
      <textarea
        {...props}
        className={
          app ? `nb-app-field ${props.className ?? ''}` : props.className
        }
        id={controlId}
        aria-invalid={error ? true : undefined}
        aria-describedby={
          error ? `${controlId}-error` : hint ? `${controlId}-hint` : undefined
        }
      />
      {hint && !error && (
        <FieldFeedback id={`${controlId}-hint`}>{hint}</FieldFeedback>
      )}
      {error && (
        <FieldFeedback
          tone="error"
          className="nb-textarea-error"
          id={`${controlId}-error`}
        >
          {error}
        </FieldFeedback>
      )}
    </label>
  );
}

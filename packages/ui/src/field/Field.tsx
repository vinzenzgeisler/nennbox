import { FieldFeedback } from '../field/FieldFeedback.js';
import React, { useId } from 'react';

export function Field({
  label,
  error,
  announceError = false,
  hint,
  children,
  ...props
}: React.InputHTMLAttributes<HTMLInputElement> & {
  label: string;
  error?: string;
  announceError?: boolean;
  hint?: string;
}) {
  const generatedId = useId();
  const id = props.id ?? `field-${generatedId}`;
  return (
    <label className="nb-field" htmlFor={id}>
      <span>{label}</span>
      <input
        {...props}
        id={id}
        aria-label={props['aria-label'] ?? label}
        aria-invalid={!!error || undefined}
        aria-describedby={
          error ? `${id}-error` : hint ? `${id}-hint` : undefined
        }
      />
      {hint && !error && (
        <FieldFeedback id={`${id}-hint`}>{hint}</FieldFeedback>
      )}
      {error && (
        <FieldFeedback
          tone="error"
          announce={announceError}
          className="nb-error"
          id={`${id}-error`}
        >
          {error}
        </FieldFeedback>
      )}
      {children}
    </label>
  );
}

export function SelectField({
  label,
  children,
  labelHidden = false,
  ...props
}: React.SelectHTMLAttributes<HTMLSelectElement> & {
  label: string;
  labelHidden?: boolean;
}) {
  const generatedId = useId();
  const id = props.id ?? `select-${generatedId}`;
  return (
    <label className="nb-field" htmlFor={id}>
      <span className={labelHidden ? 'nb-visually-hidden' : undefined}>
        {label}
      </span>
      <select {...props} id={id}>
        {children}
      </select>
    </label>
  );
}

export function FieldTextarea({
  label,
  error,
  hint,
  ...props
}: React.TextareaHTMLAttributes<HTMLTextAreaElement> & {
  label: string;
  error?: string;
  hint?: string;
}) {
  const generatedId = useId();
  const id = props.id ?? `textarea-${generatedId}`;
  return (
    <label className="nb-field" htmlFor={id}>
      <span>{label}</span>
      <textarea
        {...props}
        id={id}
        aria-invalid={!!error || undefined}
        aria-describedby={
          error ? `${id}-error` : hint ? `${id}-hint` : undefined
        }
      />
      {hint && !error && (
        <FieldFeedback id={`${id}-hint`}>{hint}</FieldFeedback>
      )}
      {error && (
        <FieldFeedback tone="error" className="nb-error" id={`${id}-error`}>
          {error}
        </FieldFeedback>
      )}
    </label>
  );
}

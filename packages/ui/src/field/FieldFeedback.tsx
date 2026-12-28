import type { ReactNode } from 'react';

/** Shared inline feedback. IDs are supplied by the owning control, never generated here. */
export function FieldFeedback({
  id,
  tone = 'info',
  className = '',
  children,
}: {
  id?: string | undefined;
  tone?: 'info' | 'warning' | 'error' | 'success';
  className?: string;
  children: ReactNode;
}) {
  return (
    <small id={id} className={`nb-field-feedback is-${tone} ${className}`}>
      {children}
    </small>
  );
}

import type { ReactNode } from 'react';

/** Shared inline feedback. IDs are supplied by the owning control, never generated here. */
export function FieldFeedback({
  id,
  tone = 'info',
  className = '',
  announce = false,
  children,
}: {
  id?: string | undefined;
  tone?: 'info' | 'warning' | 'error' | 'success';
  className?: string;
  announce?: boolean;
  children: ReactNode;
}) {
  return (
    <small
      id={id}
      role={announce && tone === 'error' ? 'alert' : undefined}
      className={`nb-field-feedback is-${tone} ${className}`}
    >
      {children}
    </small>
  );
}

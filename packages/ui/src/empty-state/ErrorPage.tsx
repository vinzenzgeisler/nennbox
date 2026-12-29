import type { ReactNode } from 'react';
import { EmptyState } from './EmptyState.js';

/** Context and working actions come from the host; never expose backend details. */
export function ErrorPage({
  title,
  description,
  code,
  action,
}: {
  title: string;
  description: string;
  code?: '403' | '404' | '500';
  action?: ReactNode;
}) {
  return (
    <EmptyState
      className="nb-error-page"
      role="alert"
      title={title}
      description={description}
      icon={code ? <span>{code}</span> : undefined}
      action={action}
    />
  );
}

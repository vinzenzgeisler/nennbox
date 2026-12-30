import type { ReactNode } from 'react';

/** Compact participant summary, including long names and payment references. */
export function RegistrationDetails({
  children,
  label,
}: {
  children: ReactNode;
  label?: string;
}) {
  return (
    <dl className="nb-reg-details" aria-label={label}>
      {children}
    </dl>
  );
}
export function RegistrationDetail({
  label,
  children,
}: {
  label: ReactNode;
  children: ReactNode;
}) {
  return (
    <div>
      <dt>{label}</dt>
      <dd>{children}</dd>
    </div>
  );
}

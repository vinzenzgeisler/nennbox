import type { ReactNode } from 'react';
import { Button } from '../button/Button.js';

export function ParticipantLanguage({
  value,
  options,
  onChange,
  label,
}: {
  value: string;
  options: readonly { value: string; label: string }[];
  onChange: (value: string) => void;
  label: string;
}) {
  return (
    <div className="nb-participant-language" role="group" aria-label={label}>
      {options.map((option) => (
        <Button
          key={option.value}
          variant="text"
          aria-pressed={option.value === value}
          onClick={() => onChange(option.value)}
        >
          {option.label}
        </Button>
      ))}
    </div>
  );
}

export function ParticipantIdentity({
  name,
  logo,
  href = '#portal-overview',
}: {
  name: string;
  logo?: string | undefined;
  href?: string;
}) {
  return (
    <a className="nb-participant-identity" href={href}>
      {logo && <img src={logo} alt="" />}
      <span>{name}</span>
    </a>
  );
}

export function ParticipantAccount({
  name,
  label,
  href = '#portal-settings',
}: {
  name?: string | undefined;
  label: string;
  href?: string;
}) {
  const initials =
    name
      ?.split(' ')
      .filter(Boolean)
      .map((part) => part[0])
      .slice(0, 2)
      .join('') || '↗';
  return (
    <a className="nb-participant-avatar" href={href} aria-label={label}>
      {initials}
    </a>
  );
}

/** A calm key/value row, including long participant-supplied values. */
export function ParticipantRecord({
  title,
  children,
  action,
}: {
  title: ReactNode;
  children?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="nb-participant-record">
      <div>
        <strong>{title}</strong>
        {children}
      </div>
      {action && <div className="nb-participant-record-action">{action}</div>}
    </div>
  );
}

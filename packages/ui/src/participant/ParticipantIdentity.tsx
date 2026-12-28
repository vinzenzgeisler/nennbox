import type { ReactNode } from 'react';
import { RegistrationSelect } from '../registration/RegistrationSelect.js';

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
    <label className="nb-participant-language">
      <span className="nb-visually-hidden">{label}</span>
      <RegistrationSelect
        aria-label={label}
        value={value}
        onChange={(event) => onChange(event.target.value)}
      >
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </RegistrationSelect>
    </label>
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
      ?.trim()
      .split(/\s+/)
      .filter(Boolean)
      .map((part) => part[0]?.toLocaleUpperCase())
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

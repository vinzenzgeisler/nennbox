import { Signet } from '@nennbox/ui';
import type { View } from './navigationRegistry.js';

export function ShellBrand() {
  return (
    <span className="nb-app-brand">
      <span className="nb-app-brand-icon">
        <Signet />
      </span>
      <strong>NENNBOX</strong>
    </span>
  );
}

export function ShellUser({
  identity,
}: {
  identity?:
    { name: string; role: string; organization?: string } | null | undefined;
}) {
  if (!identity) return undefined;
  return (
    <span className="nb-user-identity">
      <b aria-hidden="true">
        {identity.name
          .split(/\s+/)
          .map((part) => part[0])
          .slice(0, 2)
          .join('')
          .toUpperCase()}
      </b>
      <span>
        <strong>{identity.name}</strong>
        <small>{identity.organization ?? identity.role}</small>
      </span>
    </span>
  );
}

export function nennungsschluss(view: View, days: number | null) {
  if (view !== 'entries' || days === null) return undefined;
  return days >= 0
    ? `Nennungsschluss in ${days} Tagen`
    : 'Nennungsschluss vorbei';
}

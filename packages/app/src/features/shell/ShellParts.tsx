import { detectAuthLocale } from '../signin/signin-copy.js';
import { Button, Signet } from '@nennbox/ui';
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
  onOpenSecurity,
  menuOpen,
}: {
  identity?:
    { name: string; role: string; organization?: string } | null | undefined;
  onOpenSecurity?: (() => void) | undefined;
  menuOpen?: boolean;
}) {
  if (!identity) return undefined;
  const content = (
    <>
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
    </>
  );
  if (!onOpenSecurity)
    return <span className="nb-user-identity">{content}</span>;
  return (
    <Button
      variant="text"
      size={40}
      className="nb-user-identity nb-user-button"
      aria-haspopup="menu"
      aria-expanded={menuOpen}
      title={detectAuthLocale() === 'en' ? 'Profile menu' : 'Profilmenü'}
      onClick={onOpenSecurity}
    >
      {content}
    </Button>
  );
}

export function nennungsschluss(view: View, days: number | null) {
  if (view !== 'entries' || days === null) return undefined;
  return days >= 0
    ? `Nennungsschluss in ${days} Tagen`
    : 'Nennungsschluss vorbei';
}

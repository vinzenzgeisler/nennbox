import { useEffect, useRef, useState } from 'react';
import { AppButton } from '@nennbox/ui';
import { getEmailCodeAuth, signOut } from '../../auth.js';
import { ShellUser } from './ShellParts.js';
import { useSupportAvailable } from './useSupportAvailable.js';
import { detectAuthLocale } from '../signin/signin-copy.js';
import './profile-menu.css';

type Identity = { name: string; role: string; organization?: string };
export function ProfileMenu({
  identity,
  canAdmin,
  onNavigate,
  onEvents,
}: {
  identity?: Identity | null | undefined;
  canAdmin: boolean;
  onNavigate: (id: string) => void;
  onEvents: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [anchor, setAnchor] = useState({ left: 0, bottom: 0 });
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLDivElement>(null);
  const support = useSupportAvailable();
  const english = detectAuthLocale() === 'en';
  const builtin = getEmailCodeAuth() !== null;
  useEffect(() => {
    if (!open) return;
    const position = () => {
      const rect = trigger.current?.getBoundingClientRect();
      if (rect)
        setAnchor({
          left: rect.left,
          bottom: window.innerHeight - rect.top + 8,
        });
    };
    position();
    window.addEventListener('resize', position);
    const close = (event: PointerEvent) => {
      if (event.target instanceof Node && !root.current?.contains(event.target))
        setOpen(false);
    };
    const keys = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        setOpen(false);
        trigger.current?.querySelector('button')?.focus();
      }
      if (['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) {
        const items = Array.from(
          root.current?.querySelectorAll<HTMLButtonElement>(
            '[role="menuitem"]',
          ) ?? [],
        );
        const index = items.indexOf(
          document.activeElement as HTMLButtonElement,
        );
        event.preventDefault();
        const next =
          event.key === 'Home'
            ? 0
            : event.key === 'End'
              ? items.length - 1
              : (index + (event.key === 'ArrowUp' ? -1 : 1) + items.length) %
                items.length;
        items[next]?.focus();
      }
      if (event.key === 'Tab') setOpen(false);
    };
    root.current
      ?.querySelector<HTMLButtonElement>('[role="menuitem"]')
      ?.focus();
    document.addEventListener('pointerdown', close);
    root.current?.addEventListener('keydown', keys);
    const current = root.current;
    return () => {
      window.removeEventListener('resize', position);
      document.removeEventListener('pointerdown', close);
      current?.removeEventListener('keydown', keys);
    };
  }, [open]);
  if (!identity) return null;
  const action = (label: string, id: string, detail?: string) => (
    <AppButton
      type="button"
      role="menuitem"
      onClick={() => {
        setOpen(false);
        onNavigate(id);
      }}
    >
      <span>
        <strong>{label}</strong>
        {detail && <small>{detail}</small>}
      </span>
      <span aria-hidden="true">›</span>
    </AppButton>
  );
  return (
    <div ref={root} className="nb-profile-anchor">
      <div ref={trigger}>
        <ShellUser
          identity={identity}
          onOpenSecurity={() => setOpen((value) => !value)}
          menuOpen={open}
        />
      </div>
      {open && (
        <div
          role="menu"
          aria-label={english ? 'Profile menu' : 'Profilmenü'}
          className="nb-profile-menu"
          style={anchor}
        >
          <div className="nb-profile-heading">
            <strong>{identity.name}</strong>
            <small>
              {identity.role} · {identity.organization}
            </small>
          </div>
          <h3>{english ? 'My account' : 'Mein Konto'}</h3>
          {builtin &&
            action(
              english ? 'Account · Name & language' : 'Konto · Name & Sprache',
              'profile:account',
            )}
          {builtin &&
            action(
              english ? 'Passkeys & password' : 'Passkeys & Passwort',
              'profile:security',
            )}
          {builtin &&
            action(
              english ? 'Signed-in devices' : 'Angemeldete Geräte',
              'profile:devices',
            )}
          <h3>{english ? 'Event' : 'Veranstaltung'}</h3>
          <AppButton
            type="button"
            role="menuitem"
            onClick={() => {
              setOpen(false);
              onEvents();
            }}
          >
            {english ? 'Switch event' : 'Veranstaltung wechseln'}
            <span aria-hidden="true">›</span>
          </AppButton>
          {canAdmin &&
            action(english ? 'Team' : 'Team verwalten', 'account:team')}
          {canAdmin &&
            action(english ? 'Settings' : 'Einstellungen', 'account')}
          <h3>{english ? 'Help & support' : 'Hilfe & Support'}</h3>
          {action(english ? 'Help' : 'Hilfe öffnen', 'profile:help')}
          {support &&
            action(
              english
                ? 'Contact NENNBOX support'
                : 'NENNBOX-Support kontaktieren',
              'profile:support',
            )}
          <div className="nb-profile-signout">
            <AppButton role="menuitem" onClick={() => void signOut()}>
              {english ? 'Sign out' : 'Abmelden'}
            </AppButton>
          </div>
        </div>
      )}
    </div>
  );
}

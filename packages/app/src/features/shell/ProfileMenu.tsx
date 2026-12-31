import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AppButton, Icon, type IconName } from '@nennbox/ui';
import { getEmailCodeAuth, signOut } from '../../auth.js';
import { ShellUser } from './ShellParts.js';
import { useSupportAvailable } from './useSupportAvailable.js';
import { detectAuthLocale } from '../signin/signin-copy.js';
import './profile-menu.css';
import { listStaffSessions } from '../../passkeys.js';
import { HelpLinks } from './HelpLinks.js';
import { useEventScoped } from './SessionPermissions.js';

type Identity = { name: string; role: string; organization?: string };
export function ProfileMenu({
  identity,
  canAdmin,
  eventName,
  onNavigate,
  onEvents,
}: {
  identity?: Identity | null | undefined;
  canAdmin: boolean;
  eventName?: string | undefined;
  onNavigate: (id: string) => void;
  onEvents: () => void;
}) {
  const [sessionCount, setSessionCount] = useState<number>();
  const [open, setOpen] = useState(false);
  const eventScoped = useEventScoped();
  const [anchor, setAnchor] = useState({ left: 0, bottom: 0 });
  const root = useRef<HTMLDivElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLDivElement>(null);
  const support = useSupportAvailable();
  const english = detectAuthLocale() === 'en';
  const builtin = getEmailCodeAuth() !== null;
  useEffect(() => {
    if (!open || !builtin) return;
    let active = true;
    void listStaffSessions(english ? 'en' : 'de')
      .then((sessions) => {
        if (active) setSessionCount(sessions.length);
      })
      .catch(() => {
        /* Optional detail. */
      });
    return () => {
      active = false;
    };
  }, [open, builtin, english]);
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
      if (
        event.target instanceof Node &&
        !root.current?.contains(event.target) &&
        !menu.current?.contains(event.target)
      )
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
          menu.current?.querySelectorAll<HTMLButtonElement>(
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
    menu.current
      ?.querySelector<HTMLButtonElement>('[role="menuitem"]')
      ?.focus();
    document.addEventListener('pointerdown', close);
    // The menu lives in a portal, so the trigger and the menu each need the key handler.
    const targets = [root.current, menu.current];
    for (const target of targets) target?.addEventListener('keydown', keys);
    return () => {
      window.removeEventListener('resize', position);
      document.removeEventListener('pointerdown', close);
      for (const target of targets)
        target?.removeEventListener('keydown', keys);
    };
  }, [open]);
  if (!identity) return null;
  const action = (
    label: string,
    id: string,
    icon: IconName,
    detail?: string,
  ) => (
    <AppButton
      type="button"
      role="menuitem"
      tone="ghost"
      aria-label={label}
      onClick={() => {
        setOpen(false);
        onNavigate(id);
      }}
    >
      <Icon name={icon} />
      <span className="nb-profile-copy">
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
          onOpenSecurity={() => {
            setSessionCount(undefined);
            setOpen((value) => !value);
          }}
          menuOpen={open}
        />
      </div>
      {open &&
        createPortal(
          <div
            ref={menu}
            role="menu"
            aria-label={english ? 'Profile menu' : 'Profilmenü'}
            className="nb-app-design nb-profile-menu"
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
                english
                  ? 'Account · Name & language'
                  : 'Konto · Name & Sprache',
                'profile:account',
                'person',
                identity.name.split(/\s+/)[0] +
                  ' · ' +
                  (english ? 'English' : 'Deutsch'),
              )}
            {builtin &&
              action(
                english ? 'Passkeys & password' : 'Passkeys & Passwort',
                'profile:security',
                'link',
                english
                  ? 'Manage passkeys or change password'
                  : 'Passkeys verwalten oder Passwort ändern',
              )}
            {builtin &&
              action(
                english ? 'Signed-in devices' : 'Angemeldete Geräte',
                'profile:devices',
                'approval',
                sessionCount === undefined
                  ? undefined
                  : sessionCount +
                      (english ? ' active sessions' : ' aktive Sitzungen'),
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
              <Icon name="calendar" />
              <span className="nb-profile-copy">
                <strong>
                  {english ? 'Switch event' : 'Veranstaltung wechseln'}
                </strong>
                {eventName && <small>{eventName}</small>}
              </span>
              <span aria-hidden="true">›</span>
            </AppButton>
            {canAdmin &&
              !eventScoped &&
              action(
                english ? 'Team' : 'Team verwalten',
                'account:team',
                'person',
                english
                  ? 'Members and invitations'
                  : 'Mitglieder und Einladungen',
              )}
            {canAdmin &&
              action(
                english ? 'Settings' : 'Einstellungen',
                'account',
                'settings',
                english
                  ? 'Club, event and system'
                  : 'Verein, Veranstaltung und System',
              )}
            <h3>
              {support
                ? english
                  ? 'Help & support'
                  : 'Hilfe & Support'
                : english
                  ? 'Help'
                  : 'Hilfe'}
            </h3>
            <HelpLinks english={english} onFollow={() => setOpen(false)} />
            {support &&
              action(
                english
                  ? 'Contact NENNBOX support'
                  : 'NENNBOX-Support kontaktieren',
                'profile:support',
                'mail',
                english
                  ? 'Question about the app, not for participants'
                  : 'Frage zur App, nicht an Teilnehmende',
              )}
            <div className="nb-profile-signout">
              <AppButton
                role="menuitem"
                tone="ghost"
                onClick={() => void signOut()}
              >
                <Icon name="next" />
                <span className="nb-profile-copy">
                  {english ? 'Sign out' : 'Abmelden'}
                </span>
                <span aria-hidden="true">›</span>
              </AppButton>
            </div>
          </div>,
          document.body,
        )}
    </div>
  );
}

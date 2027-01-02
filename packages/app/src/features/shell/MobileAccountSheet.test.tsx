// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { MobileAccountSheet } from './MobileAccountSheet.js';
import { MobileShellHeader } from './MobileShellHeader.js';
import {
  MobileShellContext,
  useMobileShellState,
} from './MobileShellContext.js';
import { NoEventSelected } from '../remote/RemoteNotice.js';
import { useRef } from 'react';
import { HelpLinksSchema } from '@nennbox/contracts';
import { RuntimeHelp } from './RuntimeCapabilities.js';
const mocks = vi.hoisted(() => ({ support: false }));

vi.mock('../../passkeys.js', () => ({
  passkeysSupported: () => false,
  listStaffSessions: vi.fn(async () => []),
}));
vi.mock('../../auth.js', () => ({
  signOut: vi.fn(),
  adminFetch: vi.fn(
    async () => new Response(JSON.stringify({ enabled: mocks.support })),
  ),
  getEmailCodeAuth: vi.fn(() => ({})),
}));

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

beforeEach(() => {
  vi.spyOn(navigator, 'language', 'get').mockReturnValue('de-DE');
});

let root: ReturnType<typeof createRoot>;
let host: HTMLDivElement;
afterEach(() => {
  act(() => root?.unmount());
  host?.remove();
  vi.restoreAllMocks();
  mocks.support = false;
});
const events = [
  { id: 'a', name: 'Bergpreis 2027', status: 'open' as const },
  { id: 'b', name: 'Vorjahr', status: 'archived' as const },
];
const identity = {
  name: 'Anna Admin',
  role: 'Administrator',
  organization: 'Club',
};
function mount(node: React.ReactNode) {
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  act(() => root.render(node));
}
const press = (scope: ParentNode, label: string | RegExp) => {
  const item = [...scope.querySelectorAll<HTMLElement>('button')].find(
    (button) =>
      typeof label === 'string'
        ? button.textContent?.trim().startsWith(label)
        : label.test(button.textContent ?? ''),
  );
  if (!item) throw new Error(`no button ${String(label)}`);
  act(() => item.click());
};

it('shows name and e-mail-like identity as the head, then event, documents, settings and a separate sign-out', () => {
  const onNavigate = vi.fn();
  const setSheet = vi.fn();
  mount(
    <MobileAccountSheet
      sheet="account"
      setSheet={setSheet}
      identity={identity}
      initials="AA"
      events={events}
      activeEvent="a"
      canAdmin
      onNavigate={onNavigate}
    />,
  );
  const dialog = document.querySelector('dialog')!;
  expect(dialog.querySelector('.nb-account-head')!.textContent).toContain(
    'Anna Admin',
  );
  const labels = [...dialog.querySelectorAll('.nb-sheet-option')].map((item) =>
    item.firstElementChild!.firstChild!.textContent!.trim(),
  );
  // #360 adds real self-services before the unchanged event/document entries.
  expect(labels).toEqual([
    'Konto · Name & Sprache',
    'Passkeys & Passwort',
    'Angemeldete Geräte',
    'Veranstaltung wechseln',
    'Dokumente',
    'Team verwalten',
    'Einstellungen',
    // #378: actual external help links replace the help-dialog command.
    'Dokumentation',
    'Fehler melden',
    'Repository',
    'Changelog / Releases',
    'Abmelden',
  ]);
  expect(dialog.querySelector('.nb-account-danger .is-danger')).not.toBeNull();
  expect(dialog.textContent).toContain('Bergpreis 2027');
  press(dialog, 'Dokumente');
  expect(onNavigate).toHaveBeenCalledWith('exports');
  press(dialog, 'Einstellungen');
  expect(onNavigate).toHaveBeenCalledWith('account');
  press(dialog, 'Veranstaltung wechseln');
  expect(setSheet).toHaveBeenCalledWith('events');
  press(dialog, 'Passkeys & Passwort');
  expect(onNavigate).toHaveBeenCalledWith('profile:security');
  press(dialog, 'Angemeldete Geräte');
  expect(onNavigate).toHaveBeenCalledWith('profile:devices');
});

it.each(['community', 'cloud'] as const)(
  'shows help on the phone and gates enabled support by %s mode',
  async (deploymentMode) => {
    mocks.support = true;
    await act(async () =>
      mount(
        <RuntimeHelp.Provider
          value={{
            deploymentMode,
            helpLinks: HelpLinksSchema.parse({
              issues: 'https://issues.example.test/new',
            }),
          }}
        >
          <MobileAccountSheet
            sheet="account"
            setSheet={vi.fn()}
            identity={identity}
            initials="AA"
            events={events}
            activeEvent="a"
            canAdmin
            onNavigate={vi.fn()}
          />
        </RuntimeHelp.Provider>,
      ),
    );
    const dialog = document.querySelector('dialog')!;
    const links = [...dialog.querySelectorAll<HTMLAnchorElement>('a')];
    expect(links).toHaveLength(4);
    expect(links[1]?.href).toBe('https://issues.example.test/new');
    for (const link of links) {
      expect(link.target).toBe('_blank');
      expect(link.rel).toContain('noopener');
    }
    expect(dialog.textContent?.includes('NENNBOX-Support kontaktieren')).toBe(
      deploymentMode === 'cloud',
    );
  },
);

it('leaves out Einstellungen without the admin role', () => {
  mount(
    <MobileAccountSheet
      sheet="account"
      setSheet={vi.fn()}
      identity={identity}
      initials="AA"
      events={events}
      activeEvent="a"
      canAdmin={false}
      onNavigate={vi.fn()}
    />,
  );
  expect(document.querySelector('dialog')!.textContent).not.toContain(
    'Einstellungen',
  );
});

const header = (
  over: Partial<Parameters<typeof MobileShellHeader>[0]> = {},
) => (
  <MobileShellHeader
    view="messages"
    settingsView={false}
    hidden={false}
    identity={identity}
    events={events}
    activeEvent="a"
    canAdmin
    canMessages
    canTickets
    unreadTickets={2}
    onNavigate={vi.fn()}
    slotRef={vi.fn()}
    {...over}
  />
);

it('reaches Tickets through the segment under Nachrichten', () => {
  const onNavigate = vi.fn();
  mount(header({ onNavigate }));
  const segment = host.querySelector('.nb-mobile-segment')!;
  expect(segment.textContent).toContain('Nachrichten');
  press(segment, /^Tickets/);
  expect(onNavigate).toHaveBeenCalledWith('tickets');
});

it('puts the 44 px profile button on main pages, not on pages reached from it', () => {
  mount(header({ view: 'entries' }));
  expect(host.querySelector('.nb-account-button')).not.toBeNull();
  expect(host.querySelector('.nb-mheader-back')).toBeNull();
  act(() => root.unmount());
  host.remove();
  mount(header({ view: 'exports' }));
  expect(host.querySelector('.nb-account-button')).toBeNull();
  expect(host.querySelector('.nb-mheader')).toBeNull();
  // Documents supply the same header locally so subpages can go back to their hub.
});

it('shows no event name or kicker on any phone page', () => {
  mount(header({ view: 'overview' }));
  expect(host.querySelector('.nb-mheader-kicker')).toBeNull();
  expect(host.querySelector('.nb-mheader-lead')!.textContent).toBe('');
  expect(host.textContent).not.toContain('Bergpreis 2027');
  act(() => root.unmount());
  host.remove();
  mount(header({ view: 'entries' }));
  expect(host.textContent).not.toContain('Bergpreis 2027');
});

it('switches the event from the profile sheet and closes it', () => {
  const setSheet = vi.fn();
  const onEventChange = vi.fn();
  mount(
    <MobileAccountSheet
      sheet="events"
      setSheet={setSheet}
      identity={identity}
      initials="AA"
      events={events}
      activeEvent="a"
      canAdmin={false}
      onEventChange={onEventChange}
      onNavigate={vi.fn()}
    />,
  );
  const dialog = document.querySelector('dialog[open], dialog')!;
  press(dialog, 'Bergpreis 2027');
  expect(onEventChange).toHaveBeenCalledWith('a');
  expect(setSheet).toHaveBeenCalledWith(null);
});

function ShellWithEventAsks() {
  const nav = useRef(() => undefined);
  const search = useRef(null);
  const [value] = useMobileShellState(nav, search);
  return (
    <MobileShellContext.Provider value={value}>
      {header({ view: 'overview' })}
      <NoEventSelected appDesign />
    </MobileShellContext.Provider>
  );
}

it('opens the same event chooser from the empty state as from the profile', () => {
  mount(<ShellWithEventAsks />);
  expect(host.textContent).toContain('Keine Veranstaltung gewählt');
  press(host, 'Veranstaltung wählen');
  expect(document.querySelector('dialog[open]')?.textContent ?? '').toContain(
    'Bergpreis 2027',
  );
});

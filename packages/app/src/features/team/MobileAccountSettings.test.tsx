// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, expect, it, vi } from 'vitest';
import { defaultRegistrationFormConfig } from '@nennbox/contracts';
import { AccountSettings } from './AccountSettings.js';
import { SessionAccess } from '../shell/SessionPermissions.js';
import { MobileShellContext } from '../shell/MobileShellContext.js';

vi.mock('../../auth.js', () => ({
  adminFetch: vi.fn(async () => new Response('{}', { status: 503 })),
}));
vi.mock('../registration/useRegistrationConfig.js', () => ({
  useRegistrationConfig: () => ({
    config: defaultRegistrationFormConfig,
    loaded: true,
    error: null,
  }),
}));
vi.mock('../legal/LegalTextsSettings.js', () => ({
  LegalTextsSettings: () => <p>Legal editor</p>,
}));
vi.mock(
  '../participant-notifications/ParticipantNotificationSettings.js',
  () => ({ ParticipantNotificationSettings: () => <p>Mail editor</p> }),
);
vi.mock('./TeamView.js', () => ({ TeamView: () => <p>Team editor</p> }));
vi.mock('../event-setup/EventPaymentSettings.js', () => ({
  EventPaymentSettings: () => <p>Payment editor</p>,
}));
vi.mock('../domain/DomainSettings.js', () => ({
  DomainSettings: () => <p>Domain editor</p>,
}));
vi.mock('../club/ClubSettings.js', () => ({
  ClubSettings: () => <p>Club editor</p>,
}));
(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;
let root: ReturnType<typeof createRoot>;
let host: HTMLDivElement;
afterEach(() => {
  act(() => root?.unmount());
  host?.remove();
  window.history.replaceState(null, '', '/');
});
/** The overview waits for its status checks (#456): let them settle before looking. */
async function mount(
  compact = true,
  canManageModules = true,
  eventScoped = false,
) {
  vi.stubGlobal('matchMedia', () => ({
    matches: compact,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }));
  const navigate = vi.fn();
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  await act(async () =>
    root.render(
      <SessionAccess
        permissions={['role:admin', 'event:write']}
        eventScoped={eventScoped}
      >
        <MobileShellContext.Provider
          value={{ navigate, headerSlot: null, setSearch: vi.fn() }}
        >
          <AccountSettings
            eventId="event"
            onNavigate={navigate}
            canManageModules={canManageModules}
          >
            <p>Registration editor</p>
          </AccountSettings>
        </MobileShellContext.Provider>
      </SessionAccess>,
    ),
  );
  return navigate;
}
function press(label: string) {
  const button = [...host.querySelectorAll('button')].find(
    (item) =>
      item.textContent?.trim() === label ||
      item.getAttribute('aria-label') === label,
  );
  expect(button, label).toBeDefined();
  act(() => button!.click());
}
// #357 replaces the old two broad groups with the six approved purpose-based groups.
it('uses six compact groups with chevrons, opens editors and returns with the same header', async () => {
  const navigate = await mount();
  expect(host.querySelectorAll('.nb-mgroup')).toHaveLength(6);
  expect(host.querySelector('.nb-app-settings-nav')).toBeNull();
  expect(host.querySelectorAll('.nb-mgroup .nb-mrow-main')).toHaveLength(15);
  expect(
    [...host.querySelectorAll('.nb-mgroup .nb-mrow-main')].some((item) =>
      item.textContent?.includes('Erscheinungsbild'),
    ),
  ).toBe(true);
  press('Formular');
  expect(host.textContent).toContain('Registration editor');
  expect(host.querySelector('h1')?.textContent).toBe('Formular');
  press('Zurück zu Einstellungen');
  press('Vereinsdaten');
  expect(host.textContent).toContain('Club editor');
  press('Zurück zu Einstellungen');
  press('Module');
  expect(navigate).toHaveBeenLastCalledWith('account:modules:');
  press('Zurück zur Übersicht');
  expect(navigate).toHaveBeenLastCalledWith('overview');
});
it('preserves legal-text deep links and clears them when returning to the hub', async () => {
  window.location.hash = '#legal-texts';
  await mount();
  expect(host.textContent).toContain('Legal editor');
  press('Zurück zu Einstellungen');
  expect(window.location.hash).toBe('');
  expect(host.querySelectorAll('.nb-mgroup')).toHaveLength(6);
});
it('hides module management without permission', async () => {
  await mount(true, false);
  expect(host.textContent).not.toContain('Module');
});
// Approved hub has full-width groups; editor subpages retain their local navigation.
it('retains desktop editor navigation and cards without a mobile header', async () => {
  await mount(false);
  expect(host.querySelectorAll('.nb-app-settings-nav')).toHaveLength(1);
  expect(host.querySelector('.nb-app-settings-card')).not.toBeNull();
  expect(host.querySelector('.nb-mheader')).toBeNull();
  const club = [...host.querySelectorAll('button')].find(
    (item) => item.querySelector('strong')?.textContent === 'Vereinsdaten',
  )!;
  act(() => club.click());
  expect(host.querySelector('.nb-app-settings-nav')).not.toBeNull();
  expect(host.textContent).toContain('Club editor');
});

it('keeps routed settings in the same desktop submenu and preserves module permission', async () => {
  const navigate = await mount(false, false);
  const links = () => [...host.querySelectorAll<HTMLAnchorElement>('nav a')];
  expect(links().find((link) => link.textContent === 'Module')).toBeUndefined();
  const workflow = links().find(
    (link) => link.textContent === 'Nennungsablauf',
  );
  expect(workflow).toBeDefined();
  act(() => workflow!.click());
  expect(navigate).toHaveBeenLastCalledWith('account:workflow:');
  const setup = links().find(
    (link) => link.textContent === 'Eckdaten & Klassen',
  );
  act(() => setup!.click());
  expect(navigate).toHaveBeenLastCalledWith('account:setup:');
});

it.each([true, false])(
  'offers event settings in the member menu (compact=%s) without club editors',
  async (compact) => {
    await mount(compact, false, true);
    for (const label of [
      'Formular',
      'Teilnehmerbereich',
      'E-Mail-Vorlagen',
      'Erscheinungsbild',
    ])
      expect(host.textContent).toContain(label);
    for (const label of [
      'Vereinsdaten',
      'Teilnehmer-Gedächtnis',
      'Module',
      'Team & Rollen',
      'Zahlungsarten',
      'Rechtstexte',
      'Verein & Team',
      'Versandregeln',
      'Zahlungswege',
    ])
      expect(host.textContent).not.toContain(label);
  },
);
it('keeps a direct club settings link closed for an event member', async () => {
  window.location.hash = '#settings/club';
  await mount(false, false, true);
  expect(host.textContent).not.toContain('Club editor');
  expect(host.textContent).toContain('404');
});
it('opens event templates without mounting automatic club mail settings', async () => {
  window.location.hash = '#settings/notifications';
  await mount(true, false, true);
  expect(host.textContent).toContain('E-Mail-Vorlagen der Veranstaltung');
  expect(host.textContent).not.toContain('Mail editor');
});

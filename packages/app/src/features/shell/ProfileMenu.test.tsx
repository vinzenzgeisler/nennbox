// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, expect, it, vi } from 'vitest';
import { ProfileMenu } from './ProfileMenu.js';
import { HelpLinksSchema } from '@nennbox/contracts';
import { RuntimeHelp } from './RuntimeCapabilities.js';
const mocks = vi.hoisted(() => ({ support: false, signOut: vi.fn() }));
vi.mock('../../auth.js', () => ({
  getEmailCodeAuth: () => ({}),
  signOut: mocks.signOut,
  adminFetch: vi.fn(async () => Response.json({ enabled: mocks.support })),
}));
vi.mock('../signin/signin-copy.js', () => ({ detectAuthLocale: () => 'de' }));
(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;
let root: ReturnType<typeof createRoot>;
let host: HTMLDivElement;
afterEach(() => {
  act(() => root?.unmount());
  host?.remove();
  mocks.support = false;
  vi.clearAllMocks();
});
async function mount(
  canAdmin = true,
  deploymentMode: 'community' | 'cloud' = 'community',
) {
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  const navigate = vi.fn();
  const events = vi.fn();
  await act(async () =>
    root.render(
      <RuntimeHelp.Provider
        value={{
          deploymentMode,
          helpLinks: HelpLinksSchema.parse({
            documentation: 'https://docs.example.test/guide',
          }),
        }}
      >
        <ProfileMenu
          identity={{
            name: 'Anna Admin',
            role: 'Administrator',
            organization: 'Club',
          }}
          canAdmin={canAdmin}
          onNavigate={navigate}
          onEvents={events}
        />
      </RuntimeHelp.Provider>,
    ),
  );
  act(() => host.querySelector<HTMLButtonElement>('.nb-user-button')!.click());
  return { navigate, events };
}
const item = (name: string) =>
  Array.from(document.querySelectorAll<HTMLButtonElement>('button[role]')).find(
    (button) => button.textContent?.startsWith(name),
  );
it('opens an anchored menu with real self-service targets, no modal overlay and support disabled by default', async () => {
  const { navigate } = await mount();
  // #378 replaces the single help dialog entry with four external links.
  expect(document.querySelectorAll('[role=menuitem]')).toHaveLength(11);
  expect(document.querySelector('dialog')).toBeNull();
  expect(document.querySelector('[aria-modal]')).toBeNull();
  expect(item('NENNBOX-Support')).toBeUndefined();
  // Portalled to the document end: no sidebar stacking context can cover it (#414).
  expect(document.querySelector('[role=menu]')?.parentElement).toBe(
    document.body,
  );
  act(() => item('Konto · Name')!.click());
  expect(navigate).toHaveBeenCalledWith('profile:account');
  expect(document.querySelector('[role=menu]')).toBeNull();
});
it('supports keyboard navigation, Escape focus restoration and outside dismissal', async () => {
  await mount();
  expect(document.activeElement).toBe(item('Konto · Name'));
  act(() =>
    document.activeElement!.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }),
    ),
  );
  expect(document.activeElement).toBe(item('Passkeys'));
  act(() =>
    document.activeElement!.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }),
    ),
  );
  expect(document.activeElement).toBe(host.querySelector('.nb-user-button'));
  act(() => host.querySelector<HTMLButtonElement>('.nb-user-button')!.click());
  act(() =>
    document.body.dispatchEvent(new Event('pointerdown', { bubbles: true })),
  );
  expect(document.querySelector('[role=menu]')).toBeNull();
});
it('hides administrative targets for readers and exposes configured support only', async () => {
  mocks.support = true;
  const { navigate } = await mount(false, 'cloud');
  expect(item('Einstellungen')).toBeUndefined();
  expect(item('Team verwalten')).toBeUndefined();
  act(() => item('NENNBOX-Support')!.click());
  expect(navigate).toHaveBeenCalledWith('profile:support');
});
it('shows configured help links but never support in Community, even when enabled', async () => {
  mocks.support = true;
  await mount();
  expect(item('NENNBOX-Support')).toBeUndefined();
  expect(document.querySelector('h3:last-of-type')?.textContent).toBe('Hilfe');
  const links = [...document.querySelectorAll<HTMLAnchorElement>('a')];
  expect(links.map((link) => link.textContent?.replace('↗', ''))).toEqual([
    'Dokumentation',
    'Fehler melden',
    'Repository',
    'Changelog / Releases',
  ]);
  expect(links[0]?.href).toBe('https://docs.example.test/guide');
  for (const link of links) {
    expect(link.target).toBe('_blank');
    expect(link.rel).toContain('noopener');
  }
});
it('shows help links alongside support in Cloud', async () => {
  mocks.support = true;
  await mount(true, 'cloud');
  expect(document.querySelectorAll('a')).toHaveLength(4);
  expect(item('NENNBOX-Support')).toBeDefined();
});

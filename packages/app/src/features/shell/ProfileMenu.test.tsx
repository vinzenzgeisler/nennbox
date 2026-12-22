// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, expect, it, vi } from 'vitest';
import { ProfileMenu } from './ProfileMenu.js';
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
async function mount(canAdmin = true) {
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  const navigate = vi.fn();
  const events = vi.fn();
  await act(async () =>
    root.render(
      <ProfileMenu
        identity={{
          name: 'Anna Admin',
          role: 'Administrator',
          organization: 'Club',
        }}
        canAdmin={canAdmin}
        onNavigate={navigate}
        onEvents={events}
      />,
    ),
  );
  act(() => host.querySelector<HTMLButtonElement>('.nb-user-button')!.click());
  return { navigate, events };
}
const item = (name: string) =>
  Array.from(host.querySelectorAll<HTMLButtonElement>('button[role]')).find(
    (button) => button.textContent?.startsWith(name),
  );
it('opens an anchored menu with real self-service targets, no modal overlay and support disabled by default', async () => {
  const { navigate } = await mount();
  expect(host.querySelectorAll('[role=menuitem]')).toHaveLength(8);
  expect(host.querySelector('dialog')).toBeNull();
  expect(host.querySelector('[aria-modal]')).toBeNull();
  expect(item('NENNBOX-Support')).toBeUndefined();
  act(() => item('Konto · Name')!.click());
  expect(navigate).toHaveBeenCalledWith('profile:account');
  expect(host.querySelector('[role=menu]')).toBeNull();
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
  expect(host.querySelector('[role=menu]')).toBeNull();
});
it('hides administrative targets for readers and exposes configured support only', async () => {
  mocks.support = true;
  const { navigate } = await mount(false);
  expect(item('Einstellungen')).toBeUndefined();
  expect(item('Team verwalten')).toBeUndefined();
  act(() => item('NENNBOX-Support')!.click());
  expect(navigate).toHaveBeenCalledWith('profile:support');
});

// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { EventSetupNavigation, setupParent } from './EventSetupNavigation.js';

vi.mock('../shell/SessionPermissions.js', () => ({
  useSessionPermission: () => true,
  useEventScoped: () => false,
}));

const widths = (narrow: boolean) =>
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: narrow && /width < 768px|max-width: 600px/.test(query),
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }));
beforeEach(() => vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true));
afterEach(() => vi.unstubAllGlobals());

function render(
  props: Partial<Parameters<typeof EventSetupNavigation>[0]> = {},
) {
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);
  const picked: string[] = [];
  act(() =>
    root.render(
      <EventSetupNavigation
        parent="setup"
        activeId="event-setup-classes"
        archived={false}
        hasDraft
        canManageModules
        navRef={() => undefined}
        onSection={(id) => picked.push('section:' + id)}
        onParent={(id) => picked.push('parent:' + id)}
        {...props}
      />,
    ),
  );
  return { host, picked, done: () => act(() => root.unmount()) };
}
const link = (host: HTMLElement, text: string) =>
  [...host.querySelectorAll('a')].find((node) => node.textContent === text)!;

it('maps editor views to the settings item they belong to', () => {
  expect(setupParent('event')).toBe('setup');
  expect(setupParent('portal')).toBe('setup');
  expect(setupParent('numbers')).toBe('workflow');
  expect(setupParent('workflow')).toBe('workflow');
});

it('unfolds the editor sections inside the settings menu on desktop', () => {
  widths(false);
  const { host, picked, done } = render();
  expect(host.querySelectorAll('nav')).toHaveLength(1);
  expect(link(host, 'Eckdaten & Klassen').getAttribute('aria-current')).toBe(
    'true',
  );
  expect(link(host, 'Klassen und Startgeld').getAttribute('aria-current')).toBe(
    'true',
  );
  // Terms are hidden once the event exists; the workflow entry is its own menu item.
  expect(link(host, 'Teilnahmebedingungen')).toBeUndefined();
  act(() => link(host, 'Fahrer-Portal').click());
  act(() => link(host, 'Nennungsablauf').click());
  expect(picked).toEqual([
    'section:event-setup-driver-portal',
    'parent:workflow',
  ]);
  done();
});

it('keeps the flat strip on phones and below 768 px', () => {
  widths(true);
  const { host, done } = render();
  expect(host.querySelector('button[aria-expanded]')).toBeNull();
  expect(link(host, 'Veranstaltung')).toBeDefined();
  expect(link(host, 'Eckdaten & Klassen')).toBeUndefined();
  done();
});

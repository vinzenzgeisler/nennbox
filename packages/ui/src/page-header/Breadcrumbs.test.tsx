// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import { Breadcrumbs } from './Breadcrumbs.js';
it('provides a navigation list with links except for the current page', () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  const host = document.createElement('div');
  host.addEventListener('click', (event) => event.preventDefault());
  const root = createRoot(host);
  const navigate = vi.fn((event) => event.preventDefault());
  try {
    act(() =>
      root.render(
        <Breadcrumbs
          label="Brotkrümel"
          leading={<span>Event</span>}
          items={[
            {
              label: 'Einstellungen',
              href: '/app/events/event/settings',
              onClick: navigate,
            },
            {
              label: 'Team',
              href: '/app/events/event/settings/team',
              onClick: navigate,
            },
          ]}
        />,
      ),
    );
    expect(host.querySelector('nav')?.getAttribute('aria-label')).toBe(
      'Brotkrümel',
    );
    expect(host.querySelectorAll('ol > li')).toHaveLength(3);
    expect(host.querySelectorAll('a')).toHaveLength(1);
    expect(host.querySelector('[aria-current="page"]')?.textContent).toBe(
      'Team',
    );
    act(() => host.querySelector('a')!.click());
    expect(navigate).toHaveBeenCalledOnce();
    act(() =>
      host
        .querySelector('a')!
        .dispatchEvent(
          new MouseEvent('click', { bubbles: true, ctrlKey: true }),
        ),
    );
    expect(navigate).toHaveBeenCalledOnce();
  } finally {
    act(() => root.unmount());
    vi.unstubAllGlobals();
  }
});

// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import { DriverPortalSettings } from './DriverPortalSettings.js';

it('links to the portal and directs change rights to the single form editor without legacy requests', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  const fetch = vi.fn();
  vi.stubGlobal('fetch', fetch);
  const container = document.createElement('div');
  const root = createRoot(container);
  try {
    await act(async () =>
      root.render(<DriverPortalSettings eventId="event" slug="rallye" />),
    );
    expect(container.textContent).toContain('Einstellungen → Nennformular');
    expect(
      container.querySelector('.nb-app-section-card h2')?.textContent,
    ).toBe('Fahrer-Portal');
    expect(container.querySelector('a')?.getAttribute('href')).toBe(
      '/events/rallye/my-entry',
    );
    expect(container.querySelector('input, button')).toBeNull();
    expect(fetch).not.toHaveBeenCalled();
  } finally {
    act(() => root.unmount());
    vi.unstubAllGlobals();
  }
});

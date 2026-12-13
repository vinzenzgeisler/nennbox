// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import { PortalLocaleProvider } from './PortalLocale.js';
import { WithdrawnHealthErasure } from './WithdrawnHealthErasure.js';

it('erases through the scoped endpoint without trying to reopen the closed portal', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  const fetchMock = vi.fn().mockResolvedValue(new Response('{"deleted":true}'));
  vi.stubGlobal('fetch', fetchMock);
  const container = document.createElement('div');
  document.body.append(container);
  const root = createRoot(container);
  try {
    await act(async () =>
      root.render(<WithdrawnHealthErasure entryId="owned" />),
    );
    await act(async () => container.querySelector('button')!.click());
    expect(fetchMock).toHaveBeenCalledExactlyOnceWith(
      '/public/driver-portal/entries/owned/health-data',
      { method: 'DELETE', credentials: 'same-origin', cache: 'no-store' },
    );
    expect(container.textContent).toContain(
      'Deine Gesundheitsdaten wurden gelöscht.',
    );
    expect(container.querySelector('button')).toBeNull();
  } finally {
    await act(async () => root.unmount());
    container.remove();
    vi.unstubAllGlobals();
  }
});

it.each([
  ['de', 429, 'Zu viele Löschversuche'],
  ['de', 503, 'Die Löschung ist vorübergehend nicht verfügbar'],
  ['en', 429, 'Too many deletion attempts'],
  ['en', 503, 'Deletion is temporarily unavailable'],
] as const)(
  'explains %s erasure failure %s and allows retry',
  async (locale, status, message) => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response('{}', { status }))
      .mockResolvedValueOnce(new Response('{"deleted":true}'));
    vi.stubGlobal('fetch', fetchMock);
    const container = document.createElement('div');
    const root = createRoot(container);
    try {
      await act(async () =>
        root.render(
          <PortalLocaleProvider locale={locale}>
            <WithdrawnHealthErasure entryId="owned" />
          </PortalLocaleProvider>,
        ),
      );
      await act(async () => container.querySelector('button')!.click());
      expect(container.textContent).toContain(message);
      expect(container.querySelector('button')!.disabled).toBe(false);
      await act(async () => container.querySelector('button')!.click());
      expect(container.querySelector('button')).toBeNull();
    } finally {
      await act(async () => root.unmount());
      vi.unstubAllGlobals();
    }
  },
);

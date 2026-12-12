// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import { MobileCashSessions } from './MobileCashSessions.js';
import type { CashSession } from './cashApi.js';

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

it('keeps the spoken name of the desktop buttons and opens the session on tap', () => {
  const host = document.createElement('div');
  document.body.append(host);
  const onOpen = vi.fn();
  const session = {
    id: 's1',
    label: 'Kasse 1',
    openedAt: '2026-12-12T10:00:00Z',
    closedAt: '2026-12-12T18:00:00Z',
    cashCents: 12000,
    cardCents: 0,
    openingCashCents: 10000,
  } as CashSession;
  act(() =>
    createRoot(host).render(
      <MobileCashSessions
        sessions={[session]}
        currency="EUR"
        listLabel="Kassensitzungen"
        openLabel={(item) => `${item.label} · Abgeschlossen`}
        onOpen={onOpen}
      />,
    ),
  );
  expect(host.querySelector('ul')?.getAttribute('aria-label')).toBe(
    'Kassensitzungen',
  );
  const row = host.querySelector<HTMLButtonElement>(
    'button[aria-label="Kasse 1 · Abgeschlossen"]',
  )!;
  act(() => row.click());
  expect(onOpen).toHaveBeenCalledWith(session);
});

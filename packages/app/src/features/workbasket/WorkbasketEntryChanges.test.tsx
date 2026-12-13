// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, expect, it, vi } from 'vitest';
import { WorkbasketOverview } from './WorkbasketOverview.js';
import { SessionPermissions } from '../shell/SessionPermissions.js';

const request = vi.hoisted(() => vi.fn());
vi.mock('../../auth.js', () => ({ adminFetch: request }));
vi.mock('./WorkbasketBulkActions.js', () => ({
  WorkbasketBulkActions: () => null,
}));
afterEach(() => {
  request.mockReset();
  vi.unstubAllGlobals();
});

it('shows pending changes in Today, opens the entry, and refreshes after a decision', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  let items = [
    {
      id: '00000000-0000-4000-8000-000000000001',
      entryId: '00000000-0000-4000-8000-000000000002',
      eventId: '00000000-0000-4000-8000-000000000003',
      fieldKey: 'model',
      oldValue: 'Alt',
      newValue: 'Neu',
      status: 'pending',
      requestedAt: '2026-12-01T10:00:00Z',
      decidedAt: null,
      decidedBy: null,
      decisionReason: null,
      participant: {
        name: 'Anna Beispiel',
        startNumber: '47',
        vehicle: 'BMW 2002',
      },
    },
  ];
  request.mockImplementation((path: string) =>
    Promise.resolve(
      Response.json(
        path.endsWith('/workbasket')
          ? { tasks: [], counts: {}, generation: 1 }
          : { items },
      ),
    ),
  );
  const host = document.createElement('div');
  const root = createRoot(host);
  const open = vi.fn();
  const openList = vi.fn();
  try {
    await act(async () =>
      root.render(
        <SessionPermissions.Provider value={['entry:read']}>
          <WorkbasketOverview
            eventId="event"
            onOpenEntry={open}
            onOpenList={openList}
            onOpenClass={vi.fn()}
          />
        </SessionPermissions.Provider>,
      ),
    );
    expect(request).toHaveBeenCalledWith(
      '/admin/events/event/entry-changes?status=pending',
      expect.objectContaining({ signal: expect.any(AbortSignal) }),
    );
    expect(host.textContent).not.toContain('Alles erledigt');
    expect(host.textContent).toContain('Änderungsanfragen (1)');
    expect(host.textContent).toContain('1 Änderungsanfrage prüfen');
    const listButton = [...host.querySelectorAll('button')].find(
      (item) => item.textContent === 'In der Nennungsliste öffnen',
    )!;
    await act(async () => listButton.click());
    expect(openList).toHaveBeenCalledWith({ pendingChanges: 'true' });
    const entryButton = host.querySelector<HTMLButtonElement>(
      '[aria-label="Nennung Anna Beispiel öffnen"]',
    )!;
    await act(async () => entryButton.click());
    expect(open).toHaveBeenCalledWith(items[0]!.entryId);
    items = [];
    await act(async () =>
      window.dispatchEvent(new Event('nennbox:entries-changed')),
    );
    expect(host.textContent).toContain('Alles erledigt');
    expect(host.textContent).not.toContain('Anna Beispiel');
  } finally {
    act(() => root.unmount());
  }
});

// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, expect, it, vi } from 'vitest';
import type { EntryResponse as Entry } from '@nennbox/contracts';
import { SessionPermissions } from '../../shell/SessionPermissions.js';
import { EntryMobileActions } from './EntryMobileActions.js';

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

let root: ReturnType<typeof createRoot>;
let host: HTMLDivElement;
afterEach(() => {
  act(() => root?.unmount());
  host?.remove();
});
const entry = {
  acceptanceStatus: 'pending',
  verificationStatus: 'unverified',
  statusProjection: {
    dimensions: [
      { key: 'entry', nextAction: { key: 'entry:accepted' }, meaning: 'open' },
    ],
  },
  availableActions: [
    'acceptance:accepted',
    'acceptance:rejected',
    'message',
    'delete',
  ],
  adminDetails: { invoice: { status: 'open' } },
} as unknown as Entry;
const workflow = {
  statuses: [
    {
      key: 'accepted',
      category: 'accepted',
      labels: { de: 'Zugelassen', en: '' },
      color: '',
    },
    {
      key: 'rejected',
      category: 'rejected',
      labels: { de: 'Abgelehnt', en: '' },
      color: '',
    },
  ],
  transitions: ['accepted', 'rejected'].map((to) => ({
    from: 'pending',
    to,
    reasonRequired: true,
  })),
};
function mount(
  handlers: Partial<
    Record<
      'onStatus' | 'onMessage' | 'onAdminAction' | 'requestDocuments',
      () => void
    >
  > = {},
) {
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  act(() =>
    root.render(
      <SessionPermissions.Provider value={['entry:write']}>
        <EntryMobileActions
          entry={entry}
          workflow={workflow}
          busy={false}
          onStatus={handlers.onStatus ?? vi.fn()}
          onVerify={vi.fn()}
          onPayment={vi.fn()}
          onDimension={vi.fn()}
          onAdminAction={handlers.onAdminAction ?? vi.fn()}
          onPassenger={vi.fn()}
          onMessage={handlers.onMessage ?? vi.fn()}
          requestDocuments={handlers.requestDocuments}
        />
      </SessionPermissions.Provider>,
    ),
  );
}
const button = (scope: ParentNode, name: string) =>
  [...scope.querySelectorAll('button')].find(
    (item) => item.textContent?.trim() === name,
  )!;

it('keeps the next step and the way to all actions in a bar that replaces the navigation', () => {
  const onStatus = vi.fn();
  mount({ onStatus });
  const bar = host.querySelector(
    '[aria-label="Aktionen"].nb-detail-action-bar',
  )!;
  expect(
    [...bar.querySelectorAll('button')].map((item) => item.textContent),
  ).toEqual(['Zulassen', 'Aktionen']);
  act(() => button(bar, 'Zulassen').click());
  expect(onStatus).toHaveBeenCalledWith(
    expect.objectContaining({ to: 'accepted' }),
  );
  expect(document.querySelector('dialog')).toBeNull();
  expect(bar.hasAttribute('data-edge')).toBe(true);
});

it('offers "Unterlagen anfordern" as the main action while documents are missing, and the status step moves into the sheet', () => {
  const requestDocuments = vi.fn();
  mount({ requestDocuments });
  const bar = host.querySelector('.nb-detail-action-bar')!;
  expect(
    [...bar.querySelectorAll('button')].map((item) => item.textContent),
  ).toEqual(['Unterlagen anfordern', 'Aktionen']);
  act(() => button(bar, 'Unterlagen anfordern').click());
  expect(requestDocuments).toHaveBeenCalledTimes(1);
  act(() => button(host, 'Aktionen').click());
  expect(document.querySelector('dialog')!.textContent).toContain('Zulassen');
});

it('lists the remaining actions in a sheet and closes it before the action runs', () => {
  const onMessage = vi.fn();
  const onAdminAction = vi.fn();
  mount({ onMessage, onAdminAction });
  act(() => button(host, 'Aktionen').click());
  const sheet = document.querySelector('dialog')!;
  const labels = [
    ...sheet.querySelectorAll(
      '.nb-sheet-body button, .nb-bottom-sheet-body button',
    ),
  ].map((item) => item.textContent);
  expect(labels).toEqual(
    expect.arrayContaining([
      'Nachricht schreiben',
      'Ablehnen …',
      'Nennung löschen …',
    ]),
  );
  // The primary step is already in the bar and is not offered twice.
  expect(labels).not.toContain('Zulassen');
  act(() => button(sheet, 'Nachricht schreiben').click());
  expect(onMessage).toHaveBeenCalledTimes(1);
  expect(document.querySelector('dialog')).toBeNull();

  act(() => button(host, 'Aktionen').click());
  act(() =>
    button(document.querySelector('dialog')!, 'Nennung löschen …').click(),
  );
  expect(onAdminAction).toHaveBeenCalledWith('delete');
});

it('leaves a destructive outcome out of the bar', () => {
  mount();
  const bar = host.querySelector('.nb-detail-action-bar')!;
  expect(bar.textContent).not.toContain('Ablehnen');
  expect(bar.textContent).not.toContain('löschen');
});

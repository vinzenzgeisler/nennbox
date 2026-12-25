// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, expect, it, vi } from 'vitest';
import type { EntryResponse } from '@nennbox/contracts';
import { SessionPermissions } from '../../shell/SessionPermissions.js';
import { EntryDesktopActions } from './EntryDesktopActions.js';

vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
let root: ReturnType<typeof createRoot>;
let host: HTMLDivElement;
afterEach(() => {
  act(() => root?.unmount());
  host?.remove();
});
function mount(actions: string[], permissions: string[] = []) {
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  const onAdminAction = vi.fn();
  act(() =>
    root.render(
      <SessionPermissions value={permissions}>
        <EntryDesktopActions
          entry={
            {
              availableActions: actions,
              verificationStatus: 'verified',
              statusProjection: { dimensions: [] },
            } as unknown as EntryResponse
          }
          workflow={null}
          busy={false}
          onStatus={vi.fn()}
          onVerify={vi.fn()}
          onPayment={vi.fn()}
          onDimension={vi.fn()}
          onAdminAction={onAdminAction}
          onPassenger={vi.fn()}
        />
      </SessionPermissions>,
    ),
  );
  return onAdminAction;
}
it('does not expose unavailable mutation controls', () => {
  mount([]);
  expect(host.querySelectorAll('button')).toHaveLength(0);
});
it('keeps class, amount, notes and deletion reachable through original callbacks', () => {
  const change = mount([
    'change_class:one',
    'adjust_amount',
    'note:internal',
    'delete',
  ]);
  for (const [label, action] of [
    ['Klasse ändern', 'change_class'],
    ['Betrag anpassen', 'adjust_amount'],
    ['Notiz hinzufügen', 'note'],
    ['Nennung löschen …', 'delete'],
  ]) {
    const button = [...host.querySelectorAll('button')].find(
      (item) => item.textContent === label,
    )!;
    expect(button).toBeTruthy();
    act(() => button.click());
    expect(change).toHaveBeenLastCalledWith(action);
  }
});

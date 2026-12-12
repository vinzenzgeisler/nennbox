// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, expect, it, vi } from 'vitest';
import type { EntryResponse as Entry } from '@nennbox/contracts';
import { ActionsSheetProvider } from './EntryActionsSheetState.js';
import { EntryMobileMissing } from './EntryMobileMissing.js';

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

let root: ReturnType<typeof createRoot>;
let host: HTMLDivElement;
afterEach(() => {
  act(() => root?.unmount());
  host?.remove();
});
const entry = (over: object) =>
  ({
    waiverReceived: true,
    statusProjection: { dimensions: [] },
    ...over,
  }) as unknown as Entry;
function mount(value: Entry, onTab = vi.fn()) {
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  act(() =>
    root.render(
      <ActionsSheetProvider>
        <EntryMobileMissing entry={value} onTab={onTab} />
      </ActionsSheetProvider>,
    ),
  );
  return onTab;
}

it('lists only what is open, each row leading somewhere', () => {
  const onTab = mount(
    entry({
      waiverReceived: false,
      documentProjection: { requiredCount: 2, uploadedRequiredCount: 0 },
    }),
  );
  const rows = [...host.querySelectorAll('li > button')];
  expect(rows.map((row) => row.querySelector('strong')!.textContent)).toEqual([
    'Unterlagen',
    'Haftverzicht',
  ]);
  act(() => (rows[1] as HTMLElement).click());
  expect(onTab).toHaveBeenCalledWith('documents');
  expect(host.querySelector('h2')!.textContent).toBe('Was fehlt');
});

it('shows nothing at all when nothing is missing', () => {
  mount(entry({}));
  expect(host.querySelector('.nb-mmissing')).toBeNull();
});

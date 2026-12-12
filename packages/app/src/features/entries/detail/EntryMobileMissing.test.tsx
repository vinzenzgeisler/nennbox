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
function mount(
  value: Entry,
  onTab = vi.fn(),
  extra: Partial<Parameters<typeof EntryMobileMissing>[0]> = {},
) {
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  act(() =>
    root.render(
      <ActionsSheetProvider>
        <EntryMobileMissing entry={value} onTab={onTab} {...extra} />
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

it('shows a duplicate once above fields and opens the linked entry', () => {
  const onOpenRelated = vi.fn().mockResolvedValue(undefined);
  mount(
    entry({
      statusProjection: {
        dimensions: [],
        hints: [
          {
            key: 'double_starter',
            present: true,
            relatedEntries: [{ entryId: 'other', startNumber: '69' }],
          },
        ],
      },
    }),
    vi.fn(),
    {
      onOpenRelated,
      warnings: [
        {
          ruleId: 'duplicatePerson',
          entryId: 'one',
          classId: 'c',
          reason: 'Dieselbe Person ist mehrfach genannt',
          severity: 'warning',
          fields: ['firstName', 'lastName', 'dateOfBirth', 'email'],
        },
      ],
    },
  );
  const rows = host.querySelectorAll('li > button');
  expect(rows).toHaveLength(1);
  expect(rows[0]!.textContent).toBe('Mögliche Doppelnennung · Nr. 69');
  act(() => (rows[0] as HTMLElement).click());
  expect(onOpenRelated).toHaveBeenCalledWith('other');
});

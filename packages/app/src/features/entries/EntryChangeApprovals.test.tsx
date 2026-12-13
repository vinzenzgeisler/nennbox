// @vitest-environment jsdom
import { act } from 'react';
import { DataTable } from '@nennbox/ui';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { EntryResponse as Entry } from '@nennbox/contracts';
import { EntryChangeApprovals } from './EntryChangeApprovals.js';
import { AdminEntryRow } from './AdminEntryRow.js';
import { pendingChangeText } from './pendingChangeText.js';

const request = vi.hoisted(() => vi.fn());
vi.mock('../../auth.js', () => ({ adminFetch: request }));
const entry = {
  id: '00000000-0000-4000-8000-000000000002',
  acceptanceStatus: 'pending',
  pendingChangeSummary: [
    { fieldKey: 'model', requestedAt: '2026-12-01T10:00:00Z' },
    { fieldKey: 'phone', requestedAt: '2026-12-02T10:00:00Z' },
  ],
  adminDetails: {
    driver: { name: 'Anna Beispiel' },
    vehicle: { make: 'Lancia', model: 'Stratos' },
    eventClass: { name: 'Rallye' },
  },
} as Entry;
let root: ReturnType<typeof createRoot>;
let host: HTMLDivElement;
beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.clearAllMocks();
  vi.unstubAllGlobals();
});
it('shows batched requested fields/date in a normal row without per-entry loading; opens detail', async () => {
  const open = vi.fn().mockResolvedValue(undefined);
  await act(async () =>
    root.render(
      <EntryChangeApprovals empty={false}>
        <DataTable
          headers={[
            'Auswahl',
            'Nennung',
            'Klasse',
            'Status',
            'Vollständigkeit',
            'Aktionen',
          ]}
        >
          <AdminEntryRow
            entry={entry}
            eventId="event"
            selected={null}
            selectedIds={new Set()}
            setSelection={vi.fn()}
            classes={[]}
            workflow={null}
            openEntry={open}
            onChangeStatus={vi.fn()}
          />
        </DataTable>
      </EntryChangeApprovals>,
    ),
  );
  expect(host.textContent).toContain('Anna Beispiel');
  expect(host.textContent).toContain('Beantragt: Modell, Telefon · 1.12.2026');
  expect(host.textContent).toContain(
    'Bis zur Freigabe gelten die bisherigen Angaben',
  );
  expect(host.textContent).not.toContain('geladen');
  expect(request).not.toHaveBeenCalled();
  await act(async () =>
    host.querySelector<HTMLButtonElement>('.nb-entry-list-open')!.click(),
  );
  expect(open).toHaveBeenCalledWith(entry.id);
});
it('uses the earliest request date and does not invent a summary', () => {
  expect(pendingChangeText(entry)).toContain('1.12.2026');
  expect(pendingChangeText({ ...entry, pendingChangeSummary: [] })).toBeNull();
});
it('shows the empty queue instead of rows or per-entry requests', async () => {
  await act(async () =>
    root.render(<EntryChangeApprovals empty>Not a row</EntryChangeApprovals>),
  );
  expect(host.textContent).toContain('Keine offenen Änderungswünsche.');
  expect(host.textContent).not.toContain('Not a row');
  expect(request).not.toHaveBeenCalled();
});

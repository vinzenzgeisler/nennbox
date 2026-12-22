// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { initialQuery, type EntryQuery } from '../entries/AdminEntriesModel.js';
import { SessionPermissions } from '../shell/SessionPermissions.js';
import { RuntimeCapabilities } from '../shell/RuntimeCapabilities.js';
import { PrintDocuments } from './PrintDocuments.js';

const { request } = vi.hoisted(() => ({ request: vi.fn() }));
vi.mock('../entries/AdminEntriesModel.js', async (original) => ({
  ...(await original<object>()),
  request,
}));
vi.mock('@nennbox/ui', async (original) => {
  const ui = await original<typeof import('@nennbox/ui')>();
  return {
    ...ui,
    FormDialog: ({
      children,
      onConfirm,
      onClose,
      confirmLabel,
      confirmDisabled,
    }: {
      children: React.ReactNode;
      onConfirm: () => void;
      onClose: () => void;
      confirmLabel: string;
      confirmDisabled: boolean;
    }) => (
      <div role="dialog">
        {children}
        <ui.AppButton disabled={confirmDisabled} onClick={onConfirm}>
          {confirmLabel}
        </ui.AppButton>
        <ui.AppButton onClick={onClose}>Schließen</ui.AppButton>
      </div>
    ),
  };
});

let root: ReturnType<typeof createRoot>;
let host: HTMLDivElement;
const jobId = '33333333-3333-4333-8333-333333333333';
let eventId: string;
let filters: EntryQuery;
let selectedIds: string[];
function render(permissions = ['entry:print', 'event:write']) {
  act(() =>
    root.render(
      <RuntimeCapabilities.Provider value={['documents.print']}>
        <SessionPermissions.Provider value={permissions}>
          <PrintDocuments
            eventId={eventId}
            filters={filters}
            selectedIds={selectedIds}
          />
        </SessionPermissions.Provider>
      </RuntimeCapabilities.Provider>,
    ),
  );
}
function button(label: string) {
  return Array.from(host.querySelectorAll('button')).find(
    (item) => item.textContent === label,
  );
}
function click(label: string) {
  expect(button(label), label).toBeDefined();
  act(() => button(label)!.click());
}
function changeScope(value: string) {
  const select = Array.from(host.querySelectorAll('select')).find((item) =>
    Array.from(item.options).some((option) => option.value === 'accepted'),
  )!;
  act(() => {
    select.value = value;
    select.dispatchEvent(new Event('change', { bubbles: true }));
  });
}
async function finish() {
  await act(async () => button('Erzeugen')!.click());
  await act(async () => vi.advanceTimersByTimeAsync(2000));
  expect(button('Haftverzicht herunterladen')).toBeDefined();
}
beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.useFakeTimers();
  request
    .mockReset()
    .mockImplementation(
      async (path: string) =>
        new Response(
          JSON.stringify(
            path.endsWith('/status')
              ? { status: 'finished' }
              : { jobId, status: 'running' },
          ),
          { status: path.endsWith('/status') ? 200 : 202 },
        ),
    );
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  eventId = 'event-a';
  filters = { ...initialQuery, search: 'Thomas' };
  selectedIds = ['entry-b', 'entry-a'];
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it('invalidates a selection PDF immediately when switching to all accepted entries', async () => {
  render();
  click('Drucken');
  await finish();
  changeScope('accepted');
  expect(button('Haftverzicht herunterladen')).toBeUndefined();
  expect(button('Erzeugen')).toBeDefined();
});

it('invalidates a filtered PDF after closing, changing filters and reopening', async () => {
  selectedIds = [];
  render();
  click('Drucken');
  await finish();
  click('Schließen');
  filters = { ...filters, waiverReceived: 'false' };
  render();
  click('Drucken');
  expect(button('Haftverzicht herunterladen')).toBeUndefined();
});

it('invalidates a selection PDF after closing, changing selected IDs and reopening', async () => {
  render();
  click('Drucken');
  await finish();
  click('Schließen');
  selectedIds = ['entry-c'];
  render();
  click('Drucken');
  expect(button('Haftverzicht herunterladen')).toBeUndefined();
});

it('never offers an old event PDF after switching events', async () => {
  render();
  click('Drucken');
  await finish();
  eventId = 'event-b';
  render();
  expect(button('Haftverzicht herunterladen')).toBeUndefined();
});

it('keeps normalized equivalent selection and filter requests downloadable', async () => {
  render();
  click('Drucken');
  await finish();
  selectedIds = ['entry-a', 'entry-b', 'entry-a'];
  render();
  expect(button('Haftverzicht herunterladen')).toBeDefined();
  changeScope('filtered');
  await finish();
  filters = {
    ...filters,
    search: ' Thomas ',
    sort: 'driver',
    direction: 'asc',
  };
  render();
  expect(button('Haftverzicht herunterladen')).toBeDefined();
});

it.each(['object storage', 'canonical origin'])(
  'hides generation without documents.print (missing %s), explains why and never offers settings in the list',
  () => {
    // Both provider configurations omit documents.print in runtime bootstrap.
    act(() =>
      root.render(
        <SessionPermissions.Provider value={['entry:print', 'event:write']}>
          <PrintDocuments eventId={eventId} />
        </SessionPermissions.Provider>,
      ),
    );
    expect(button('Drucken')).toBeUndefined();
    expect(button('Druckeinstellungen')).toBeUndefined();
    expect(host.querySelector('[role="status"]')?.textContent).toContain(
      'Drucken ist derzeit nicht verfügbar',
    );
    expect(request).not.toHaveBeenCalled();
  },
);

it('reuses an uncertain queue key only for the same normalized event request', async () => {
  request.mockResolvedValue(new Response(null, { status: 503 }));
  render();
  click('Drucken');
  await act(async () => button('Erzeugen')!.click());
  const key = request.mock.calls[0]![1].headers['Idempotency-Key'];
  selectedIds = ['entry-a', 'entry-b'];
  render();
  await act(async () => button('Erzeugen')!.click());
  expect(request.mock.calls[1]![1].headers['Idempotency-Key']).toBe(key);
  eventId = 'event-b';
  render();
  await act(async () => button('Erzeugen')!.click());
  expect(request.mock.calls[2]![1].headers['Idempotency-Key']).not.toBe(key);
});

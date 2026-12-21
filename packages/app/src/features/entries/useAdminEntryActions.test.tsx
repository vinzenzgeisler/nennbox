// @vitest-environment jsdom
import { act, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { EntryResponse as Entry } from '@nennbox/contracts';
import { adminFetch } from '../../auth.js';
import { useAdminEntryActions } from './useAdminEntryActions.js';
import { useOpenEntryDetail } from './useOpenEntryDetail.js';

vi.mock('../../auth.js', () => ({ adminFetch: vi.fn() }));
vi.mock('@nennbox/contracts', () => ({
  EntryResponse: { parse: (data: unknown) => data },
}));
const entry = (id: string) => ({ id, eventId: 'event' }) as Entry;
let root: ReturnType<typeof createRoot>;
let host: HTMLDivElement;
let actions: ReturnType<typeof useAdminEntryActions>;
let detail: ReturnType<typeof useOpenEntryDetail>;
let selected: Entry | null;
const openDetail = vi.fn();
const error = vi.fn();
function Harness() {
  const [value, setSelected] = useState<Entry | null>(entry('one'));
  const current = useAdminEntryActions({
    eventId: 'event',
    items: [],
    workflow: null,
    selected: value,
    setSelected,
    selectedIds: new Set(),
    clearSelection: vi.fn(),
    setRefreshRevision: vi.fn(),
    setActionError: error,
  });
  const open = useOpenEntryDetail(value, current.openEntry, openDetail);
  useEffect(() => {
    selected = value;
    actions = current;
    detail = open;
  });
  return <p>{value?.id}</p>;
}
beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  act(() => root.render(<Harness />));
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.clearAllMocks();
  vi.unstubAllGlobals();
});
function pending() {
  let finish!: (response: Response) => void;
  vi.mocked(adminFetch).mockReturnValueOnce(
    new Promise((resolve) => {
      finish = resolve;
    }),
  );
  return async (id: string) =>
    act(async () => finish(Response.json(entry(id))));
}
it('does nothing on the selected row, preserving local form state and opening detail without a read', async () => {
  act(() => actions.setReason('not yet saved'));
  await act(async () => actions.openEntry('one'));
  expect(adminFetch).not.toHaveBeenCalled();
  expect(error).not.toHaveBeenCalled();
  expect(actions.reason).toBe('not yet saved');
  expect(selected?.id).toBe('one');
  await act(async () => detail('one'));
  expect(openDetail).toHaveBeenCalledOnce();
  expect(adminFetch).not.toHaveBeenCalled();
});
it('keeps the preview mounted and shares the two clicks and double-click read', async () => {
  const finish = pending();
  let first!: Promise<void>, second!: Promise<void>;
  act(() => {
    first = actions.openEntry('two');
    second = actions.openEntry('two');
    void detail('two');
  });
  expect(first).toBe(second);
  expect(adminFetch).toHaveBeenCalledTimes(1);
  expect(selected?.id).toBe('one');
  expect(openDetail).not.toHaveBeenCalled();
  await finish('two');
  await first;
  expect(selected?.id).toBe('two');
  expect(openDetail).toHaveBeenCalledOnce();
});
it('aborts an in-flight different selection when returning to the visible preview', async () => {
  const finish = pending();
  act(() => {
    void actions.openEntry('two');
  });
  const signal = vi.mocked(adminFetch).mock.calls[0]![1]!.signal!;
  await act(async () => actions.openEntry('one'));
  expect(signal.aborted).toBe(true);
  await finish('two');
  expect(selected?.id).toBe('one');
});
it('ignores a late response from a superseded selection', async () => {
  const late = pending();
  act(() => {
    void actions.openEntry('two');
  });
  const latest = pending();
  act(() => {
    void actions.openEntry('three');
  });
  await latest('three');
  await late('two');
  expect(selected?.id).toBe('three');
});
it('keeps the existing preview on failure and permits a retry', async () => {
  vi.mocked(adminFetch).mockResolvedValueOnce(
    Response.json({}, { status: 503 }),
  );
  await act(async () => actions.openEntry('two'));
  expect(selected?.id).toBe('one');
  expect(error).toHaveBeenLastCalledWith(
    'Die Nennung konnte nicht geladen werden.',
  );
  vi.mocked(adminFetch).mockResolvedValueOnce(Response.json(entry('two')));
  await act(async () => actions.openEntry('two'));
  expect(selected?.id).toBe('two');
});

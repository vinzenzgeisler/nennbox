// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { EntryResponse as Entry } from '@nennbox/contracts';
import { AppButton } from '@nennbox/ui';
import { SessionPermissions } from '../shell/SessionPermissions.js';
import { EntryDesktopMissing } from './detail/EntryDesktopMissing.js';
import {
  ListWaiverReceipts,
  useListWaiver,
  waiverOpen,
} from './ListWaiverReceipts.js';
import { request } from './AdminEntriesModel.js';

vi.mock('./AdminEntriesModel.js', async (original) => ({
  ...(await original<object>()),
  request: vi.fn(),
}));
const entry = (id: string, waiver: Record<string, unknown>) =>
  ({
    id,
    eventId: 'ev',
    waiverReceived: false,
    statusProjection: {
      dimensions: [{ key: 'waiver', required: true, ...waiver }],
    },
  }) as unknown as Entry;
const missing = entry('a', { meaning: 'missing' });
const deferred = entry('b', { meaning: 'in_progress', deferred: true });
const untracked = entry('c', { meaning: 'not_relevant', required: false });
let host: HTMLDivElement;
let root: ReturnType<typeof createRoot>;
beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.mocked(request).mockResolvedValue({ ok: true } as Response);
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.resetAllMocks();
  vi.unstubAllGlobals();
});

function Probe({ entries }: { entries: Entry[] }) {
  const waiver = useListWaiver();
  return (
    <AppButton onClick={() => void waiver.mark(entries)}>
      mark {String(waiver.canMark)}
    </AppButton>
  );
}
async function renderProbe(permissions: string[], entries: Entry[]) {
  const notify = vi.fn();
  const refresh = vi.fn();
  const fail = vi.fn();
  await act(async () =>
    root.render(
      <SessionPermissions.Provider value={permissions}>
        <ListWaiverReceipts refresh={refresh} notify={notify} fail={fail}>
          <Probe entries={entries} />
        </ListWaiverReceipts>
      </SessionPermissions.Provider>,
    ),
  );
  return { notify, refresh, fail };
}

it('treats deferred and missing waivers as open, untracked ones as not existing', () => {
  expect([missing, deferred, untracked].map(waiverOpen)).toEqual([
    true,
    true,
    false,
  ]);
});

it('marks each entry through the per-entry endpoint, audits via it and offers undo', async () => {
  const { notify, refresh } = await renderProbe(
    ['entry:inspect'],
    [missing, deferred],
  );
  await act(async () => host.querySelector('button')!.click());
  expect(
    vi.mocked(request).mock.calls.map(([path, init]) => [path, init?.body]),
  ).toEqual([
    ['/admin/events/ev/entries/a/waiver', '{"received":true}'],
    ['/admin/events/ev/entries/b/waiver', '{"received":true}'],
  ]);
  expect(refresh).toHaveBeenCalled();
  expect(notify).toHaveBeenCalledWith(
    '2 Haftverzichte als unterschrieben markiert',
    expect.any(Function),
  );
  await act(async () => notify.mock.calls[0]![1]());
  expect(vi.mocked(request).mock.calls.at(-1)![1]?.body).toBe(
    '{"received":false}',
  );
});

it('does nothing without entry:inspect', async () => {
  await renderProbe(['entry:write'], [missing]);
  expect(host.textContent).toBe('mark false');
  await act(async () => host.querySelector('button')!.click());
  expect(request).not.toHaveBeenCalled();
});

it('reports a partial failure without claiming success for the failed entries', async () => {
  vi.mocked(request)
    .mockResolvedValueOnce({ ok: true } as Response)
    .mockResolvedValueOnce({ ok: false } as Response);
  const { notify, fail } = await renderProbe(
    ['entry:inspect'],
    [missing, deferred],
  );
  await act(async () => host.querySelector('button')!.click());
  expect(fail).toHaveBeenCalledWith(expect.stringContaining('1 von 2'));
  expect(notify).toHaveBeenCalledWith(
    'Haftverzicht als unterschrieben markiert',
    expect.any(Function),
  );
});

it('offers the one-click mark in "Was fehlt" only when the caller may inspect', async () => {
  const onWaiver = vi.fn();
  const render = (props: { onWaiver?: () => void }) =>
    act(async () =>
      root.render(
        <EntryDesktopMissing entry={missing} onTab={vi.fn()} {...props} />,
      ),
    );
  await render({ onWaiver });
  const row = [...host.querySelectorAll('button')].find((item) =>
    item.textContent?.includes('Haftverzicht fehlt'),
  )!;
  expect(row.textContent).toContain('Als unterschrieben markieren');
  await act(async () => row.click());
  expect(onWaiver).toHaveBeenCalledTimes(1);
  await render({});
  expect(host.textContent).toContain('Noch nicht eingegangen');
  expect(host.textContent).not.toContain('Als unterschrieben markieren');
});

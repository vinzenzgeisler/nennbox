// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { EventRetention } from './EventRetention.js';
import { adminFetch } from '../../auth.js';
vi.mock('../../auth.js', () => ({ adminFetch: vi.fn() }));
const preview = {
  participantMonths: 12,
  healthDeleteOn: '2027-07-02',
  participantDeleteOn: '2028-06-02',
  erasedAt: null,
  accountingRetained: true,
  counts: { entries: 4, groups: 3, documents: 2, healthGroups: 1 },
};
let host: HTMLDivElement;
let root: ReturnType<typeof createRoot>;
beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  HTMLDialogElement.prototype.showModal = function () {
    this.setAttribute('open', '');
  };
  HTMLDialogElement.prototype.close = function () {
    this.removeAttribute('open');
  };
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  vi.mocked(adminFetch).mockImplementation(
    async (_url, init) =>
      new Response(JSON.stringify(init?.method === 'DELETE' ? {} : preview)),
  );
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.clearAllMocks();
  vi.unstubAllGlobals();
});
const mount = () =>
  act(async () =>
    root.render(<EventRetention eventId="event" eventName="Rallye" archived />),
  );
async function input(value: string) {
  await act(async () => {
    const field = host.querySelector<HTMLInputElement>('dialog input')!;
    Object.getOwnPropertyDescriptor(
      HTMLInputElement.prototype,
      'value',
    )!.set!.call(field, value);
    field.dispatchEvent(new Event('input', { bubbles: true }));
  });
}
it('shows separate deadlines and saves organization-wide retention before reloading the preview', async () => {
  await mount();
  expect(host.querySelector('.nb-app-section-card')).not.toBeNull();
  expect(host.querySelectorAll('.nb-app-value-row')).toHaveLength(5);
  expect(
    host.querySelector('button[type="submit"]')?.closest('.nb-app-actions'),
  ).not.toBeNull();
  expect(host.textContent).toContain('02.07.2027');
  expect(host.textContent).toContain('02.06.2028');
  expect(host.textContent).toContain('3 Anmeldungen, 4 Starts');
  expect(host.textContent).toContain('2 Unterlagen');
  await act(async () =>
    host
      .querySelector('form')!
      .dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })),
  );
  expect(adminFetch).toHaveBeenCalledWith(
    '/admin/organization/retention',
    expect.objectContaining({
      method: 'PATCH',
      body: JSON.stringify({ participantMonths: 12 }),
    }),
  );
  expect(host.textContent).toContain('für den Verein gespeichert');
});
it('requires the exact event name, does not erase on cancel, and reports erasure conflicts', async () => {
  await mount();
  const open = () =>
    Array.from(host.querySelectorAll('button'))
      .find(
        (button) => button.textContent === 'Veranstaltung endgültig löschen',
      )!
      .click();
  await act(async () => open());
  const erase = () =>
    host.querySelector<HTMLButtonElement>('dialog footer button:last-child')!;
  expect(erase().disabled).toBe(true);
  await input('rallye');
  expect(erase().disabled).toBe(true);
  await input('Rallye');
  expect(erase().disabled).toBe(false);
  await act(async () =>
    host.querySelector<HTMLButtonElement>('dialog footer button')!.click(),
  );
  expect(adminFetch).toHaveBeenCalledTimes(1);
  await act(async () => open());
  await input('Rallye');
  vi.mocked(adminFetch).mockResolvedValueOnce(
    new Response(JSON.stringify({ error: 'Veranstaltung wurde geändert.' }), {
      status: 409,
    }),
  );
  await act(async () => erase().click());
  expect(adminFetch).toHaveBeenLastCalledWith(
    '/admin/events/event',
    expect.objectContaining({
      method: 'DELETE',
      body: JSON.stringify({ confirmation: 'Rallye' }),
    }),
  );
  expect(host.textContent).toContain('Veranstaltung wurde geändert.');
  expect(host.querySelector('dialog')).not.toBeNull();
});
it('hides immediate erasure after data has already been erased', async () => {
  vi.mocked(adminFetch).mockResolvedValue(
    new Response(
      JSON.stringify({ ...preview, erasedAt: '2026-12-04T10:00:00Z' }),
    ),
  );
  await mount();
  expect(host.textContent).toContain('04.12.2026');
  expect(host.textContent).not.toContain('Veranstaltung endgültig löschen');
});

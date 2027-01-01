// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { SessionAccess } from '../shell/SessionPermissions.js';
import { EventTemplateSettings } from './EventTemplateSettings.js';
const fetch = vi.fn();
vi.mock('../../auth.js', () => ({
  adminFetch: (...args: unknown[]) => fetch(...args),
}));
const own = '20000000-0000-4000-8000-000000000001';
const local = {
  id: '30000000-0000-4000-8000-000000000001',
  eventId: own,
  name: 'Local',
  subject: 'Subject',
  textBody: 'Body',
};
const club = {
  ...local,
  id: '30000000-0000-4000-8000-000000000002',
  eventId: null,
  name: 'Club',
};
let root: ReturnType<typeof createRoot>, host: HTMLDivElement;
beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  fetch.mockReset().mockImplementation(async (_path, init) =>
    init?.method === 'POST'
      ? Response.json({
          ...local,
          ...JSON.parse(init.body),
          textBody: JSON.parse(init.body).text,
        })
      : Response.json({ items: [local, club] }),
  );
  host = document.createElement('div');
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  vi.unstubAllGlobals();
});
async function mount(permissions = ['role:admin']) {
  await act(async () =>
    root.render(
      <SessionAccess permissions={permissions} eventScoped={true}>
        <EventTemplateSettings eventId={own} />
      </SessionAccess>,
    ),
  );
}
async function select(id: string) {
  await act(async () => {
    const select = host.querySelector('select')!;
    select.value = id;
    select.dispatchEvent(new Event('change', { bubbles: true }));
  });
}
async function save() {
  await act(async () =>
    host.querySelector<HTMLButtonElement>('button')!.click(),
  );
}
it('updates only the selected event template at the event endpoint', async () => {
  await mount();
  await select(local.id);
  await save();
  const post = fetch.mock.calls.find(([, init]) => init?.method === 'POST')!;
  expect(post[0]).toBe('/admin/events/' + own + '/messages/templates');
  expect(JSON.parse(post[1].body)).toEqual({
    id: local.id,
    eventId: own,
    name: 'Local',
    subject: 'Subject',
    text: 'Body',
  });
  expect(host.textContent).toContain('Veranstaltungsvorlage gespeichert.');
});
it('copies a club template into the event without writing its inherited ID', async () => {
  await mount();
  await select(club.id);
  expect(host.textContent).toContain('Vom Verein geerbt.');
  await save();
  const post = fetch.mock.calls.find(([, init]) => init?.method === 'POST')!;
  expect(JSON.parse(post[1].body)).toEqual({
    eventId: own,
    name: 'Club',
    subject: 'Subject',
    text: 'Body',
  });
  expect(
    fetch.mock.calls.every(([path]) =>
      path.startsWith('/admin/events/' + own + '/'),
    ),
  ).toBe(true);
});
it('uses the confirmed empty permission set without offering writes', async () => {
  await mount([]);
  expect(host.querySelector('button')).toBeNull();
  expect(
    [...host.querySelectorAll('input,textarea')].every(
      (element) => (element as HTMLInputElement).disabled,
    ),
  ).toBe(true);
});
it('keeps the editor closed after a failed load', async () => {
  fetch.mockResolvedValue(new Response('{}', { status: 404 }));
  await mount();
  expect(host.textContent).toContain('nicht geladen');
  expect(host.querySelector('input')).toBeNull();
  expect(fetch).toHaveBeenCalledOnce();
});
it('does not report a rejected save as successful', async () => {
  await mount();
  await select(local.id);
  fetch.mockResolvedValue(new Response('{}', { status: 403 }));
  await save();
  expect(host.textContent).toContain('nicht gespeichert');
  expect(host.textContent).not.toContain('Veranstaltungsvorlage gespeichert.');
});

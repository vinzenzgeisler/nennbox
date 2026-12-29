// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { beforeEach, afterEach, expect, it, vi } from 'vitest';
import { TicketInbox } from './TicketInbox.js';
import { loadTickets } from './ticketsApi.js';

const admin = vi.hoisted(() => vi.fn<typeof fetch>());
vi.mock('../../auth.js', () => ({ adminFetch: admin }));
const publicFetch = vi.fn<typeof fetch>();
const ticket = {
  id: 'ticket-one',
  eventId: 'event-one',
  registrationGroupId: 'group-one',
  entryId: null,
  subject: 'My registration',
  participantEmail: 'driver@example.com',
  assigneeId: null,
  status: 'open',
  unreadCount: 1,
  createdAt: '2026-12-01T10:00:00Z',
  updatedAt: '2026-12-01T10:00:00Z',
  messages: [
    {
      id: 'public',
      body: 'Hello driver',
      author: 'office',
      internal: false,
      createdAt: '2026-12-01T10:00:00Z',
    },
    {
      id: 'secret',
      body: 'Office secret',
      author: 'office',
      internal: true,
      createdAt: '2026-12-01T10:00:00Z',
    },
  ],
};
const response = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status });
let root: Root;
let host: HTMLDivElement;
beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.stubGlobal('fetch', publicFetch);
  admin.mockReset();
  publicFetch.mockReset();
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
});
const click = async (label: string) => {
  const button = [...host.querySelectorAll('button')].find(
    (item) => item.textContent === label,
  );
  expect(button, label).toBeTruthy();
  await act(async () => button!.click());
};
const set = async (label: string, value: string) => {
  const wrap = [...host.querySelectorAll('label')].find(
    (item) => item.querySelector('span')?.textContent === label,
  )!;
  const control = wrap.querySelector('input, textarea, select')!;
  const prototype =
    control.tagName === 'TEXTAREA'
      ? HTMLTextAreaElement.prototype
      : control.tagName === 'SELECT'
        ? HTMLSelectElement.prototype
        : HTMLInputElement.prototype;
  await act(async () => {
    Object.getOwnPropertyDescriptor(prototype, 'value')!.set!.call(
      control,
      value,
    );
    control.dispatchEvent(
      new Event(control.tagName === 'SELECT' ? 'change' : 'input', {
        bubbles: true,
      }),
    );
  });
};

it('uses only the portal cookie API and hides office notes even if returned', async () => {
  publicFetch.mockImplementation(async (url) =>
    response(
      String(url).includes('/ticket-one') ? ticket : { tickets: [ticket] },
    ),
  );
  await act(async () => root.render(<TicketInbox portal locale="en" />));
  await click('My registration');
  expect(host.textContent).toContain('Hello driver');
  expect(host.textContent).not.toContain('Office secret');
  expect(host.textContent).not.toContain('Internal note');
  expect(host.textContent).not.toContain('driver@example.com');
  expect(admin).not.toHaveBeenCalled();
  await set('Message', 'My answer');
  await click('Send reply');
  const sent = publicFetch.mock.calls.find(
    ([url, init]) =>
      String(url).endsWith('/messages') && init?.method === 'POST',
  );
  expect(JSON.parse(sent![1]!.body as string)).toEqual({ body: 'My answer' });
  expect(sent![1]!.credentials).toBe('same-origin');
});

it('creates a general participant question without accepting scope or internal fields', async () => {
  publicFetch.mockImplementation(async (_url, init) =>
    response(init?.method === 'POST' ? ticket : { tickets: [] }),
  );
  await act(async () => root.render(<TicketInbox portal locale="en" />));
  const createActions = [...host.querySelectorAll('button')].filter(
    (button) => button.textContent === 'New question',
  );
  expect(createActions).toHaveLength(1);
  expect(createActions[0]!.closest('.nb-empty-state')).not.toBeNull();
  await click('New question');
  await set('Subject', 'My question');
  await set('Message', 'Please help');
  await click('Send question');
  const sent = publicFetch.mock.calls.find(
    ([, init]) => init?.method === 'POST',
  );
  expect(JSON.parse(sent![1]!.body as string)).toEqual({
    subject: 'My question',
    body: 'Please help',
  });
});

it('warns participants not to send health data but not office staff', async () => {
  publicFetch.mockImplementation(async () => response({ tickets: [] }));
  await act(async () => root.render(<TicketInbox portal locale="en" />));
  await click('New question');
  expect(host.textContent).toContain('do not write health data');
  await act(async () => root.unmount());
  root = createRoot(host);
  admin.mockImplementation(async () => response({ tickets: [] }));
  await act(async () => root.render(<TicketInbox eventId="event-one" />));
  await click('Neue Frage');
  expect(host.textContent).not.toContain('Gesundheitsdaten');
});

it('supports explicit internal office notes, assignment and status updates', async () => {
  admin.mockImplementation(async (url) =>
    response(
      String(url).endsWith('/assignees')
        ? [{ id: 'member-id', name: 'Office helper' }]
        : String(url).includes('/ticket-one')
          ? ticket
          : { tickets: [ticket] },
    ),
  );
  await act(async () => root.render(<TicketInbox eventId="event-one" />));
  await click('My registration');
  expect(host.textContent).toContain('Office secret');
  await set('Status', 'resolved');
  await set('Zuständig', 'member-id');
  await click('Speichern');
  const patch = admin.mock.calls.find(([, init]) => init?.method === 'PATCH');
  expect(JSON.parse(patch![1]!.body as string)).toEqual({
    status: 'resolved',
    assigneeId: 'member-id',
  });
  await set('Art der Antwort', 'internal');
  await set('Interne Notiz', 'Private follow-up');
  await click('Notiz speichern');
  const note = admin.mock.calls.find(
    ([url, init]) =>
      String(url).endsWith('/messages') && init?.method === 'POST',
  );
  expect(JSON.parse(note![1]!.body as string)).toEqual({
    body: 'Private follow-up',
    internal: true,
  });
});

it('maps office group and entry filters to the strict API names', async () => {
  admin.mockResolvedValue(response({ tickets: [] }));
  await loadTickets(false, {
    eventId: 'e',
    group: 'g',
    entry: 'n',
    status: 'open',
  });
  const url = new URL(String(admin.mock.calls[0]![0]), 'https://example.test');
  expect(Object.fromEntries(url.searchParams)).toEqual({
    eventId: 'e',
    registrationGroupId: 'g',
    entryId: 'n',
    status: 'open',
  });
});

it('does not expose mutations in a read-only office inbox', async () => {
  admin.mockImplementation(async (url) =>
    response(
      String(url).includes('/ticket-one') ? ticket : { tickets: [ticket] },
    ),
  );
  await act(async () =>
    root.render(<TicketInbox eventId="event-one" writable={false} />),
  );
  expect(host.textContent).not.toContain('Neue Frage');
  await click('My registration');
  expect(host.querySelector('form')).toBeNull();
});

it('explains list failures and retries successfully', async () => {
  let failing = true;
  publicFetch.mockImplementation(async () =>
    failing ? response({}, 503) : response({ tickets: [] }),
  );
  await act(async () => root.render(<TicketInbox portal locale="en" />));
  expect(host.querySelector('[role="alert"]')).not.toBeNull();
  failing = false;
  await click('Try again');
  expect(host.textContent).toContain('No questions yet.');
});

it('keeps new questions in the compact list menu and mail out of detail and create', async () => {
  vi.stubGlobal(
    'matchMedia',
    vi.fn().mockReturnValue({
      matches: true,
      addEventListener() {},
      removeEventListener() {},
    }),
  );
  admin.mockImplementation(async (url) =>
    response(
      String(url).includes('ticket-mailbox')
        ? []
        : String(url).includes('/ticket-one')
          ? ticket
          : { tickets: [ticket] },
    ),
  );
  await act(async () => root.render(<TicketInbox eventId="event-one" />));
  const menu = host.querySelector('[role="menuitem"]')!;
  expect(menu.textContent).toBe('Neue Frage');
  expect(host.querySelector('.nb-ticket-actions button')).toBeNull();
  expect(host.querySelector('.nb-ticket-mail-group')).not.toBeNull();
  await act(async () =>
    host.querySelector<HTMLButtonElement>('.nb-mobile-tickets button')!.click(),
  );
  expect(host.querySelector('.nb-ticket-mail-group')).toBeNull();
  await act(async () =>
    host
      .querySelector<HTMLButtonElement>('[aria-label="Zurück zu Tickets"]')!
      .click(),
  );
  await act(async () =>
    host.querySelector<HTMLButtonElement>('[role="menuitem"]')!.click(),
  );
  expect(host.querySelector('.nb-ticket-mail-group')).toBeNull();
  expect(host.querySelector('.nb-ticket-form')).not.toBeNull();
});

// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { beforeEach, afterEach, expect, it, vi } from 'vitest';
import { DesktopTicketQueue } from './DesktopTicketQueue.js';
const admin = vi.hoisted(() => vi.fn<typeof fetch>());
vi.mock('../../auth.js', () => ({ adminFetch: admin }));
const ticket = {
  id: 'one',
  eventId: 'event',
  registrationGroupId: null,
  entryId: null,
  subject: 'Fahrerlizenz',
  participantEmail: 'paul@example.test',
  assigneeId: null,
  status: 'open',
  unreadCount: 2,
  createdAt: '2026-12-01T10:00:00Z',
  updatedAt: '2026-12-01T10:00:00Z',
  messages: [
    {
      id: 'message',
      body: 'Original mitbringen?',
      author: 'participant',
      internal: false,
      createdAt: '2026-12-01T10:00:00Z',
    },
  ],
  audit: [
    {
      id: 'change',
      action: 'updated',
      actor: 'office',
      changes: { status: 'open', assigneeId: 'member' },
      occurredAt: '2026-12-01T10:01:00Z',
    },
  ],
};
let root: Root;
let host: HTMLDivElement;
const settle = async () => {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 250));
  });
};
beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.stubGlobal(
    'matchMedia',
    vi.fn().mockReturnValue({
      matches: true,
      addEventListener() {},
      removeEventListener() {},
    }),
  );
  history.replaceState(null, '', '/app/tickets');
  admin.mockReset();
  admin.mockImplementation(
    async (url) =>
      new Response(
        JSON.stringify(
          String(url).endsWith('/assignees')
            ? [{ id: 'member', name: 'Lisa' }]
            : String(url).endsWith('/admin/events')
              ? [{ id: 'event', name: 'Bergpreis' }]
              : String(url).includes('/admin/tickets/one')
                ? ticket
                : String(url).endsWith('/parked')
                  ? []
                  : { tickets: [ticket] },
        ),
        { status: 200 },
      ),
  );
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
  const button = [...host.querySelectorAll('button')].find((item) =>
    item.textContent?.includes(label),
  );
  expect(button, label).toBeTruthy();
  await act(async () => button!.click());
  await settle();
};
const change = async (label: string, value: string) => {
  const wrap = [...host.querySelectorAll('label')].find(
    (item) => item.querySelector('span')?.textContent === label,
  )!;
  const control = wrap.querySelector('input, select')!;
  const proto =
    control.tagName === 'SELECT'
      ? HTMLSelectElement.prototype
      : HTMLInputElement.prototype;
  await act(async () => {
    Object.getOwnPropertyDescriptor(proto, 'value')!.set!.call(control, value);
    control.dispatchEvent(
      new Event(control.tagName === 'SELECT' ? 'change' : 'input', {
        bubbles: true,
      }),
    );
  });
  await settle();
};
it('keeps the list beside its preview, renders the existing audit, and opens a durable detail URL', async () => {
  await act(async () =>
    root.render(<DesktopTicketQueue eventId="event" writable />),
  );
  await settle();
  await click('Fahrerlizenz');
  expect(host.querySelector('.nb-ticket-queue-list')).not.toBeNull();
  expect(host.querySelector('[aria-label="Ticket-Vorschau"]')).not.toBeNull();
  expect(host.textContent).toContain('Original mitbringen?');
  expect(host.textContent).toContain('Status: Offen · Zuständig: Lisa');
  await click('Detailseite öffnen');
  expect(location.search).toContain('ticket=one');
  expect(location.search).toContain('ticketView=detail');
  expect(host.querySelector('.nb-ticket-queue-list')).toBeNull();
  await click('‹ Zur Warteschlange');
  expect(location.search).not.toContain('ticket=');
  expect(host.querySelector('.nb-ticket-queue-list')).not.toBeNull();
});
it('sends search, assignment, age, sorting and mine through server-side filters', async () => {
  await act(async () =>
    root.render(<DesktopTicketQueue eventId="event" writable />),
  );
  await settle();
  await change('Tickets suchen', 'Lizenz');
  await change('Zugewiesen', 'unassigned');
  await change('Alter seit Aktualisierung', '3');
  await change('Sortierung', 'oldest');
  const urls = () =>
    admin.mock.calls.map(([url]) => new URL(String(url), 'http://localhost'));
  expect(
    urls().some(
      (url) =>
        url.searchParams.get('search') === 'Lizenz' &&
        url.searchParams.get('assignee') === 'unassigned' &&
        url.searchParams.get('olderThanDays') === '3' &&
        url.searchParams.get('sort') === 'oldest',
    ),
  ).toBe(true);
  await click('Meine Tickets');
  expect(urls().some((url) => url.searchParams.get('assignee') === 'me')).toBe(
    true,
  );
  await click('Unzugeordnete E-Mails');
  expect(host.textContent).toContain('Keine ungeklärten E-Mails.');
});
it('does not expose mutations in a read-only queue or detail', async () => {
  await act(async () =>
    root.render(<DesktopTicketQueue eventId="event" writable={false} />),
  );
  await settle();
  expect(host.textContent).not.toContain('Neue Frage');
  await click('Fahrerlizenz');
  expect(host.querySelector('form')).toBeNull();
  expect(host.textContent).toContain('Original mitbringen?');
});
it('restores a detail URL directly and keeps office audit data in the client schema', async () => {
  history.replaceState(null, '', '/app/tickets?ticket=one&ticketView=detail');
  await act(async () =>
    root.render(<DesktopTicketQueue eventId="event" writable />),
  );
  await settle();
  expect(host.querySelector('.nb-ticket-detail-page')).not.toBeNull();
  expect(host.textContent).toContain('Zuständig: Lisa');
});
it('saves status immediately, hides success after two seconds, and keeps errors visible', async () => {
  await act(async () =>
    root.render(<DesktopTicketQueue eventId="event" writable />),
  );
  await settle();
  await click('Fahrerlizenz');
  const preview = host.querySelector('[aria-label="Ticket-Vorschau"]')!;
  expect(
    [...preview.querySelectorAll('button')].some(
      (button) => button.textContent === 'Speichern',
    ),
  ).toBe(false);
  const status = preview.querySelector('select')!;
  const setStatus = async (value: string) => {
    await act(async () => {
      status.value = value;
      status.dispatchEvent(new Event('change', { bubbles: true }));
    });
    await settle();
  };
  await setStatus('resolved');
  expect(
    admin.mock.calls.some(
      ([, init]) =>
        init?.method === 'PATCH' && String(init.body).includes('resolved'),
    ),
  ).toBe(true);
  expect(preview.textContent).toContain('Gespeichert.');
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 2100));
  });
  expect(preview.textContent).not.toContain('Gespeichert.');
  admin.mockImplementationOnce(async () => new Response('{}', { status: 500 }));
  await setStatus('waiting_participant');
  expect(preview.textContent).toContain('Änderung fehlgeschlagen.');
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 2100));
  });
  expect(preview.textContent).toContain('Änderung fehlgeschlagen.');
}, 15_000);

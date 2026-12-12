// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { beforeEach, afterEach, expect, it, vi } from 'vitest';
import { ParkedTicketMail } from './TicketMailbox.js';

const admin = vi.hoisted(() => vi.fn<typeof fetch>());
vi.mock('../../auth.js', () => ({ adminFetch: admin }));
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status });
const parked = [
  {
    messageId: '<a@t.test>',
    status: 'parked',
    reason: 'sender-unverified',
    sender: 'guest@example.test',
    subject: 'Frage',
    body: 'Meine Antwort\n> Zitat',
    createdAt: '2026-12-01T10:00:00Z',
  },
  {
    messageId: '<b@t.test>',
    status: 'failed',
    reason: 'empty-or-invalid-text',
    sender: null,
    subject: null,
    body: null,
    createdAt: '2026-12-01T11:00:00Z',
  },
];
let root: Root;
let host: HTMLDivElement;
beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  admin.mockReset();
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
});

it('shows the count, content and failed mail, and discards on request', async () => {
  let items = parked;
  admin.mockImplementation(async (url) => {
    if (String(url).endsWith('/discard')) {
      items = items.slice(1);
      return json({ ok: true });
    }
    if (String(url).startsWith('/admin/tickets')) return json({ tickets: [] });
    return json(items);
  });
  await act(async () =>
    root.render(<ParkedTicketMail eventId="event-one" writable />),
  );
  expect(host.querySelector('summary')!.textContent).toContain('(2)');
  expect(host.textContent).toContain('Meine Antwort');
  expect(host.textContent).toContain('nicht verarbeitet');
  expect(host.textContent).toContain('Kein lesbarer Text');
  const discard = [...host.querySelectorAll('button')].find(
    (b) => b.textContent === 'Verwerfen',
  )!;
  await act(async () => discard.click());
  const call = admin.mock.calls.find(([url]) =>
    String(url).endsWith('/discard'),
  )!;
  expect(JSON.parse(call[1]!.body as string)).toEqual({
    messageId: '<a@t.test>',
  });
  expect(host.querySelector('summary')!.textContent).toContain('(1)');
});

it('is read-only without write permission', async () => {
  admin.mockImplementation(async () => json(parked));
  await act(async () => root.render(<ParkedTicketMail />));
  expect(host.querySelector('button')).toBeNull();
});

it('opens compact unassigned mail through a counted chevron row, not details', async () => {
  vi.stubGlobal(
    'matchMedia',
    vi.fn().mockReturnValue({
      matches: true,
      addEventListener() {},
      removeEventListener() {},
    }),
  );
  HTMLDialogElement.prototype.showModal = function () {
    this.setAttribute('open', '');
  };
  HTMLDialogElement.prototype.close = function () {
    this.removeAttribute('open');
  };
  admin.mockImplementation(async () => json(parked));
  await act(async () => root.render(<ParkedTicketMail />));
  expect(host.querySelector('details')).toBeNull();
  const row = host.querySelector<HTMLButtonElement>('.nb-mrow-main')!;
  expect(row.textContent).toContain('Nicht zugeordnete E-Mails');
  expect(row.textContent).toContain('2');
  expect(row.querySelector('svg')).not.toBeNull();
  expect(document.querySelector('dialog[open]')).toBeNull();
  await act(async () => row.click());
  expect(document.querySelector('dialog[open]')?.textContent).toContain(
    'Meine Antwort',
  );
});

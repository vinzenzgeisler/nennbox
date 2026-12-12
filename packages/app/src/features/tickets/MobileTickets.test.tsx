// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { MobileTicketFilter, MobileTicketList } from './MobileTickets.js';
import { TicketConversation } from './TicketConversation.js';
import { ticketTranslations } from './ticketTranslations.js';
import type { Ticket } from './ticketsApi.js';

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

vi.mock('./TicketMailbox.js', () => ({
  TicketAssignee: () => <p>Zuständig-Feld</p>,
}));

const t = ticketTranslations.de;
let root: ReturnType<typeof createRoot>;
let host: HTMLDivElement;
beforeEach(() => {
  HTMLDialogElement.prototype.showModal = function showModal() {
    this.setAttribute('open', '');
  };
  HTMLDialogElement.prototype.close = function close() {
    this.removeAttribute('open');
  };
  window.matchMedia = ((query: string) => ({
    matches: true,
    media: query,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  })) as unknown as typeof window.matchMedia;
});
afterEach(() => {
  act(() => root?.unmount());
  host?.remove();
});
function mount(node: React.ReactNode) {
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  act(() => root.render(node));
}
const ticket = (over: Partial<Ticket> = {}) =>
  ({
    id: 't1',
    subject: 'Frage zur Nennung',
    status: 'open',
    participantEmail: 'max@example.test',
    updatedAt: '2027-01-02T10:00:00.000Z',
    unreadCount: 2,
    messages: [
      {
        id: 'm1',
        author: 'participant',
        body: 'Hallo',
        internal: false,
        createdAt: '2027-01-02T10:00:00.000Z',
      },
    ],
    ...over,
  }) as unknown as Ticket;

it('lists tickets as compact rows with the unread count and opens one by tap', () => {
  const onOpen = vi.fn();
  mount(<MobileTicketList t={t} items={[ticket()]} onOpen={onOpen} />);
  const row = host.querySelector<HTMLButtonElement>('.nb-mrow-main')!;
  expect(row.textContent).toContain('Frage zur Nennung');
  expect(row.textContent).toContain('Offen · max@example.test');
  expect(row.textContent).toContain('2 neu');
  expect(host.querySelector('.nb-mgroup .nb-app-pill')).not.toBeNull();
  act(() => row.click());
  expect(onOpen).toHaveBeenCalledWith('t1');
});

it('filters by status through a sheet', () => {
  const onChange = vi.fn();
  mount(<MobileTicketFilter t={t} status="" onChange={onChange} />);
  const chip = host.querySelector<HTMLButtonElement>('.nb-filter-chip')!;
  expect(chip.textContent).toContain('Status: Alle');
  act(() => chip.click());
  const radios = [...document.querySelectorAll<HTMLElement>('[role="radio"]')];
  expect(radios.map((radio) => radio.textContent)).toEqual([
    'Alle',
    'Offen',
    'Wartet auf Teilnehmer',
    'Erledigt',
  ]);
  act(() => radios[2]!.click());
  expect(onChange).toHaveBeenCalledWith('waiting_participant');
});

it('puts reply and status into a bar at the bottom with sheets for their forms', () => {
  mount(
    <TicketConversation
      ticket={ticket()}
      portal={false}
      writable
      t={t}
      locale="de"
      onSaved={async () => undefined}
    />,
  );
  const bar = host.querySelector('.nb-detail-action-bar')!;
  expect(bar.textContent).toContain('Antwort schreiben');
  expect(bar.textContent).toContain('Status');
  // The forms are not on the page until their sheet is opened.
  expect(host.querySelector('textarea')).toBeNull();
  act(() =>
    [...bar.querySelectorAll('button')]
      .find((button) => button.textContent === 'Antwort schreiben')!
      .click(),
  );
  const sheet = document.querySelector('.nb-bottom-sheet')!;
  expect(sheet.querySelector('textarea')).not.toBeNull();
  expect(sheet.textContent).toContain('Interne Notiz');
});

it('keeps the participant side on the page: no bar, form inline', () => {
  mount(
    <TicketConversation
      ticket={ticket()}
      portal
      writable
      t={t}
      locale="de"
      onSaved={async () => undefined}
    />,
  );
  expect(host.querySelector('.nb-detail-action-bar')).toBeNull();
  expect(host.querySelector('textarea')).not.toBeNull();
});

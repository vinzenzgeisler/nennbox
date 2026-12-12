// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { Receivable, RefundQueueItem } from '@nennbox/contracts';
import { SessionPermissions } from '../shell/SessionPermissions.js';
import { AdminPayments } from './AdminPayments.js';
import { MobileReceivableList } from './MobileReceivables.js';
import { MobileRefundList } from './MobileRefunds.js';

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

vi.mock('./PaymentsOverview.js', () => ({
  PaymentsOverview: () => <p>Überblick-Inhalt</p>,
}));
vi.mock('./PaymentsJournal.js', () => ({
  PaymentsJournal: () => <p>Buchungen-Inhalt</p>,
}));
vi.mock('./PaymentsReceivables.js', () => ({
  PaymentsReceivables: () => <p>Posten-Inhalt</p>,
}));
vi.mock('./PaymentsRefunds.js', () => ({
  PaymentsRefunds: () => <p>Erstattungen-Inhalt</p>,
}));
vi.mock('./PaymentsTiming.js', () => ({
  PaymentsTiming: () => <p>Fristen-Inhalt</p>,
}));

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

const receivable = (over: Partial<Receivable> = {}) =>
  ({
    invoiceId: 'inv-1',
    eventId: 'ev',
    paymentReference: 'NB-1',
    status: 'open',
    payer: { name: 'Max Muster', email: 'max@example.test' },
    entries: [{ startNumber: '12', driverName: 'Max Muster' }],
    currency: 'EUR',
    totalCents: 9000,
    paidCents: 0,
    openCents: 9000,
    dueAt: '2027-03-01T00:00:00.000Z',
    overdueDays: 4,
    methods: [],
    lastReminder: null,
    reminderCount: 0,
    checkoutPending: false,
    ...over,
  }) as unknown as Receivable;

it('shows the payments areas as a chip with a chooser sheet instead of tabs', () => {
  mount(
    <SessionPermissions.Provider value={['event:write']}>
      <AdminPayments eventId="ev" />
    </SessionPermissions.Provider>,
  );
  expect(host.querySelector('[role="tablist"]')).toBeNull();
  const chip = [...host.querySelectorAll('button')].find((button) =>
    button.textContent?.startsWith('Bereich: Überblick'),
  )!;
  expect(chip).toBeTruthy();
  act(() => chip.click());
  const options = [...document.querySelectorAll('[role="radio"]')].map(
    (option) => option.textContent,
  );
  expect(options).toEqual([
    'Überblick',
    'Offene Posten',
    'Buchungen',
    'Erstattungen',
    'Fristen und Erinnerungen',
  ]);
  act(() =>
    (
      [...document.querySelectorAll('[role="radio"]')].find((option) =>
        option.textContent?.startsWith('Buchungen'),
      ) as HTMLElement
    ).click(),
  );
  expect(host.textContent).toContain('Bereich: Buchungen');
  expect(host.textContent).toContain('Buchungen-Inhalt');
});

it('lists open items as compact rows with open amount and due text; booking-ineligible rows stay out of selection', () => {
  const onOpen = vi.fn();
  const onToggle = vi.fn();
  mount(
    <MobileReceivableList
      items={[
        receivable(),
        receivable({
          invoiceId: 'inv-2',
          payer: { name: 'Paid Person', email: null },
          status: 'paid',
          openCents: 0,
          overdueDays: null,
        }),
      ]}
      canWrite
      selecting
      selected={new Set(['inv-1'])}
      onToggle={onToggle}
      onStartSelecting={vi.fn()}
      onOpen={onOpen}
    />,
  );
  const boxes = host.querySelectorAll<HTMLButtonElement>('[role="checkbox"]');
  expect(boxes).toHaveLength(2);
  expect(boxes[0]!.getAttribute('aria-checked')).toBe('true');
  expect(boxes[0]!.textContent).toContain('90,00');
  expect(boxes[0]!.textContent).toContain('4 Tage überfällig');
  expect(host.querySelector('.nb-pay-group')).toBeTruthy();
  expect(boxes[0]!.textContent?.match(/Max Muster/g)).toHaveLength(1);
  expect(boxes[0]!.textContent).toContain('NB-1');
  expect(boxes[1]!.disabled).toBe(true);
  act(() => boxes[0]!.click());
  expect(onToggle).toHaveBeenCalledWith('inv-1');
});

it('opens an item by tap and offers "Auswählen" in the row menu only when it can be booked', () => {
  const onOpen = vi.fn();
  mount(
    <MobileReceivableList
      items={[receivable()]}
      canWrite
      selecting={false}
      selected={new Set()}
      onToggle={vi.fn()}
      onStartSelecting={vi.fn()}
      onOpen={onOpen}
    />,
  );
  act(() => host.querySelector<HTMLButtonElement>('.nb-mrow-main')!.click());
  expect(onOpen).toHaveBeenCalledWith('inv-1');
  expect(host.textContent).toContain('Auswählen');
  act(() => root.unmount());
  host.remove();
  mount(
    <MobileReceivableList
      items={[receivable()]}
      canWrite={false}
      selecting={false}
      selected={new Set()}
      onToggle={vi.fn()}
      onStartSelecting={vi.fn()}
      onOpen={onOpen}
    />,
  );
  expect(host.textContent).not.toContain('Auswählen');
});

it('opens a refund order in a sheet whose footer carries its actions', () => {
  const onAdjust = vi.fn();
  const item = {
    id: 'r1',
    payer: { name: 'Max Muster', email: null },
    paymentReference: 'NB-1',
    entryLabel: '12 Max Muster',
    trigger: 'withdrawn',
    status: 'planned',
    plannedCents: 5000,
    refundedCents: 0,
    currency: 'EUR',
    paidOnlineCents: 5000,
    percent: 100,
    percentOverride: null,
    overrideReason: null,
    failure: null,
    canExecute: false,
    canAdjust: true,
    canMarkManual: true,
  } as unknown as RefundQueueItem;
  mount(
    <MobileRefundList
      items={[item]}
      canRefund
      busy={false}
      onReopen={vi.fn()}
      onAdjust={onAdjust}
      onManual={vi.fn()}
    />,
  );
  act(() => host.querySelector<HTMLButtonElement>('.nb-mrow-main')!.click());
  const footer = document.querySelector('.nb-bottom-sheet footer')!;
  expect(footer.textContent).toContain('Anteil anpassen');
  expect(footer.textContent).toContain('Manuell überwiesen');
  expect(footer.textContent).not.toContain('Erneut ausführen');
  act(() =>
    [...footer.querySelectorAll('button')]
      .find((button) => button.textContent === 'Anteil anpassen')!
      .click(),
  );
  expect(onAdjust).toHaveBeenCalledWith(item);
});

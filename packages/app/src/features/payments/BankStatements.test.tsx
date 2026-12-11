// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { SessionPermissions } from '../shell/SessionPermissions.js';
import { BankStatements } from './BankStatements.js';
import { bankApi, type BankLine } from './bankApi.js';

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock('./bankApi.js', () => ({
  bankApi: {
    list: vi.fn(),
    preview: vi.fn(),
    importFile: vi.fn(),
    confirm: vi.fn(),
    ignore: vi.fn(),
    reopen: vi.fn(),
  },
}));
vi.mock('./paymentsApi.js', () => ({
  paymentsApi: {
    receivables: vi.fn(async () => ({
      items: [
        {
          invoiceId: 'inv-2',
          paymentReference: 'RF18000002',
          payer: { name: 'Erika Beispiel', email: null },
          entries: [],
          currency: 'EUR',
          openCents: 9000,
        },
      ],
    })),
  },
}));

const line = (extra: Partial<BankLine> = {}): BankLine => ({
  id: 'l1',
  status: 'open',
  bookingDate: '2026-05-12',
  amountCents: 9000,
  currency: 'EUR',
  payerName: 'Max Mustermann',
  payerIban: null,
  remittance: 'Nenngeld RF18 0000 0001',
  proposal: {
    confidence: 'certain',
    reason: 'reference_amount',
    invoiceId: 'inv-1',
    openCents: 9000,
    bookable: true,
  },
  invoice: {
    id: 'inv-1',
    paymentReference: 'RF180000001',
    payerName: 'Max Mustermann',
    openCents: 9000,
  },
  bookingReversed: false,
  paymentId: null,
  resolvedAt: null,
  ignoreReason: null,
  ...extra,
});
const list = (items: BankLine[]) => ({
  counts: {
    certain: items.length,
    check: 0,
    none: 2,
    booked: 1,
    reversed: 0,
    ignored: 0,
  },
  openCents: 27000,
  items,
  total: items.length,
});
let root: ReturnType<typeof createRoot>;
let host: HTMLDivElement;
beforeEach(() => {
  vi.clearAllMocks();
  HTMLDialogElement.prototype.showModal = function () {
    this.setAttribute('open', '');
  };
  HTMLDialogElement.prototype.close = function () {
    this.removeAttribute('open');
  };
  window.matchMedia = ((query: string) => ({
    matches: false,
    media: query,
    addEventListener() {},
    removeEventListener() {},
  })) as unknown as typeof window.matchMedia;
  vi.mocked(bankApi.list).mockResolvedValue(list([line()]));
});
afterEach(() => {
  act(() => root?.unmount());
  host?.remove();
});
async function mount(permissions: string[]) {
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  await act(async () => {
    root.render(
      <SessionPermissions.Provider value={permissions}>
        <BankStatements eventId="ev" />
      </SessionPermissions.Provider>,
    );
  });
}
const click = async (text: string) => {
  const button = [...document.querySelectorAll('button')].find(
    (item) => item.textContent?.trim() === text,
  );
  expect(button, text).toBeTruthy();
  await act(async () => {
    button!.click();
  });
};

it('shows the proposal with counts and books only after the confirm click', async () => {
  vi.mocked(bankApi.confirm).mockResolvedValue({ ok: true, body: {} });
  await mount(['payment:write']);
  expect(host.textContent).toContain('Sicher (1)');
  expect(host.textContent).toContain('Nicht zuordenbar (2)');
  expect(host.textContent).toContain('Max Mustermann');
  expect(host.textContent).toContain('Zahlungsreferenz im Verwendungszweck');
  expect(bankApi.confirm).not.toHaveBeenCalled();
  await click('Bestätigen und buchen');
  expect(bankApi.confirm).toHaveBeenCalledWith('ev', 'l1', 'inv-1');
  expect(host.textContent).toContain('wurden als Zahlung gebucht');
  expect(bankApi.list).toHaveBeenCalledTimes(2);
});

it('shows the server refusal and reloads the current state', async () => {
  vi.mocked(bankApi.confirm).mockResolvedValue({
    ok: false,
    message: 'Dieser Eingang wurde inzwischen bearbeitet.',
  });
  await mount(['payment:write']);
  await click('Bestätigen und buchen');
  expect(host.textContent).toContain('inzwischen bearbeitet');
  expect(bankApi.list).toHaveBeenCalledTimes(2);
});

it('offers no confirm button for an unbookable proposal, but manual assignment', async () => {
  vi.mocked(bankApi.list).mockResolvedValue(
    list([
      line({
        proposal: {
          confidence: 'check',
          reason: 'reference_overpayment',
          invoiceId: 'inv-1',
          openCents: 5000,
          bookable: false,
        },
      }),
    ]),
  );
  await mount(['payment:write']);
  expect(host.textContent).not.toContain('Bestätigen und buchen');
  expect(host.textContent).toContain('Kann so nicht gebucht werden');
  vi.mocked(bankApi.confirm).mockResolvedValue({ ok: true, body: {} });
  await click('Rechnung zuordnen');
  expect(document.querySelector('dialog')!.textContent).toContain(
    'Erika Beispiel',
  );
  await click('Hierher buchen');
  expect(bankApi.confirm).toHaveBeenCalledWith('ev', 'l1', 'inv-2');
});

it('requires a reason to ignore and can reopen an ignored line', async () => {
  vi.mocked(bankApi.ignore).mockResolvedValue({ ok: true, body: {} });
  await mount(['payment:write']);
  await click('Ignorieren');
  const textarea = document.querySelector('dialog textarea')!;
  await act(async () => {
    Object.getOwnPropertyDescriptor(
      HTMLTextAreaElement.prototype,
      'value',
    )!.set!.call(textarea, 'Spende');
    textarea.dispatchEvent(new Event('input', { bubbles: true }));
  });
  const confirm = [...document.querySelectorAll('dialog button')].find(
    (b) => b.textContent === 'Ignorieren',
  ) as HTMLButtonElement;
  await act(async () => confirm.click());
  expect(bankApi.ignore).toHaveBeenCalledWith('ev', 'l1', 'Spende');
  vi.mocked(bankApi.list).mockResolvedValue(
    list([
      line({
        status: 'ignored',
        proposal: null,
        invoice: null,
        ignoreReason: 'Spende',
      }),
    ]),
  );
  vi.mocked(bankApi.reopen).mockResolvedValue({ ok: true, body: {} });
  await click('Ignoriert (0)');
  await click('Wieder öffnen');
  expect(bankApi.reopen).toHaveBeenCalledWith('ev', 'l1');
});

it('offers the reversed bookings as their own view and reopens them', async () => {
  const reversed = line({
    status: 'booked',
    bookingReversed: true,
    proposal: null,
    paymentId: 'p1',
    resolvedAt: '2026-05-13T10:00:00.000Z',
  });
  const withReversed = (items: BankLine[]) => ({
    ...list(items),
    counts: { ...list(items).counts, reversed: 1 },
  });
  vi.mocked(bankApi.list).mockResolvedValue(withReversed([line()]));
  await mount(['payment:write']);
  expect(host.textContent).toContain('Storniert (1)');
  vi.mocked(bankApi.list).mockResolvedValue(withReversed([reversed]));
  vi.mocked(bankApi.reopen).mockResolvedValue({ ok: true, body: {} });
  await click('Storniert (1)');
  expect(host.textContent).toContain('storniert');
  expect(host.textContent).toContain('neu zuzuordnen');
  await click('Wieder öffnen');
  expect(bankApi.reopen).toHaveBeenCalledWith('ev', 'l1');
});

it('does not offer a reopen for a booking that still stands', async () => {
  vi.mocked(bankApi.list).mockResolvedValue(
    list([line({ status: 'booked', proposal: null, paymentId: 'p1' })]),
  );
  await mount(['payment:write']);
  await click('Gebucht (1)');
  expect(host.textContent).not.toContain('Wieder öffnen');
});

it('hides the import but keeps assigning when bank transfer was switched off', async () => {
  await act(async () => {
    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);
    root.render(
      <SessionPermissions.Provider value={['payment:write']}>
        <BankStatements eventId="ev" importEnabled={false} />
      </SessionPermissions.Provider>,
    );
  });
  expect(host.textContent).not.toContain('Kontoauszug importieren');
  expect(host.textContent).toContain('Bestätigen und buchen');
  expect(host.textContent).toContain('Ignorieren');
});

it('is read-only without payment:write: no import, no actions', async () => {
  await mount(['payment:read']);
  expect(host.textContent).toContain('Max Mustermann');
  expect(host.textContent).not.toContain('Kontoauszug importieren');
  expect(host.textContent).not.toContain('Bestätigen und buchen');
  expect(host.textContent).not.toContain('Ignorieren');
});

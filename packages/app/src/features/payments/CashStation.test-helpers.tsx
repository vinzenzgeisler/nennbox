import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, vi } from 'vitest';
import { SessionPermissions } from '../shell/SessionPermissions.js';
import { AdminPayments } from './AdminPayments.js';
import { CashStation } from './CashStation.js';
import { cashApi, cashSearchText, type CashSession } from './cashApi.js';
import { downloadFile, paymentsApi } from './paymentsApi.js';

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock('./PaymentsOverview.js', () => ({
  PaymentsOverview: () => <p>Überblick</p>,
}));
vi.mock('./paymentsApi.js', () => ({
  paymentsApi: { overview: vi.fn(), receivables: vi.fn() },
  downloadFile: vi.fn(),
  receiptPath: (id: string) => `/admin/payments/${id}/receipt.pdf`,
}));
vi.mock('./cashApi.js', async (original) => ({
  ...(await original<typeof import('./cashApi.js')>()),
  cashApi: {
    sessions: vi.fn(),
    reports: vi.fn(),
    open: vi.fn(),
    book: vi.fn(),
    close: vi.fn(),
  },
}));

export let root: ReturnType<typeof createRoot>;
export let host: HTMLDivElement;
let compact = false;
export function setCompact(value: boolean) {
  compact = value;
}
export const session: CashSession = {
  payments: [],
  id: 's1',
  label: 'Kasse Nord',
  actor: 'Kassierer',
  openedAt: '2026-12-11',
  closedAt: null,
  openingCashCents: 2000,
  cashCents: 9000,
  cardCents: 4000,
  countedCashCents: null,
  differenceCents: null,
};
const row = {
  invoiceId: 'inv-1',
  eventId: 'ev',
  paymentReference: 'NB-123',
  status: 'open',
  payer: { name: 'Max Muster', email: null },
  entries: [{ startNumber: '12', driverName: 'Max' }],
  currency: 'EUR',
  openCents: 9000,
  checkoutPending: false,
};
beforeEach(() => {
  vi.clearAllMocks();
  compact = false;
  HTMLDialogElement.prototype.showModal = function () {
    this.setAttribute('open', '');
  };
  HTMLDialogElement.prototype.close = function () {
    this.removeAttribute('open');
  };
  window.matchMedia = ((query: string) => ({
    matches: compact,
    media: query,
    addEventListener() {},
    removeEventListener() {},
  })) as unknown as typeof window.matchMedia;
  vi.mocked(cashApi.sessions).mockResolvedValue({ sessions: [session] });
  vi.mocked(paymentsApi.overview).mockResolvedValue({
    currency: 'EUR',
    activeMethods: { onsite: true },
  } as never);
  vi.mocked(paymentsApi.receivables).mockResolvedValue({
    items: [row],
    total: 1,
    activeMethods: { onsite: true },
  } as never);
});
afterEach(() => {
  act(() => root?.unmount());
  host?.remove();
});
export async function mount(node: React.ReactNode) {
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  await act(async () => {
    root.render(node);
  });
}
export const buttons = () => [
  ...document.querySelectorAll<HTMLButtonElement>('button'),
];
export async function click(text: string) {
  const button = buttons().find((item) => item.textContent?.trim() === text);
  expect(button, text).toBeTruthy();
  await act(async () => {
    button!.click();
  });
}
export async function fill(label: string, value: string) {
  const input =
    document.querySelector<HTMLInputElement>(`input[aria-label="${label}"]`) ??
    [...document.querySelectorAll('label')]
      .find((item) => item.textContent?.includes(label))
      ?.querySelector('input');
  expect(input, label).toBeTruthy();
  await act(async () => {
    Object.getOwnPropertyDescriptor(
      HTMLInputElement.prototype,
      'value',
    )!.set!.call(input, value);
    input!.dispatchEvent(new Event('input', { bubbles: true }));
  });
}

export {
  SessionPermissions,
  AdminPayments,
  CashStation,
  cashApi,
  cashSearchText,
  downloadFile,
  paymentsApi,
};

// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { SessionPermissions } from '../shell/SessionPermissions.js';
import { AdminPayments } from './AdminPayments.js';
import { cashApi } from './cashApi.js';
import { paymentsApi } from './paymentsApi.js';

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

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

const overview = {
  currency: 'EUR',
  activeMethods: { onsite: true, transfer: true, online: false },
  totals: {
    invoicedCents: 9000,
    receivedCents: 0,
    openCents: 9000,
    openCount: 1,
    overdueCents: 0,
    overdueCount: 0,
    refundsOpenCents: 0,
    refundsOpenCount: 0,
    refundedCents: 0,
  },
  byMethod: [],
  inflow: [],
  attention: {
    failedRefunds: 0,
    expiredCheckouts: 0,
    pendingCheckouts: 0,
    overdueInvoices: 0,
    unassignedBankLines: 0,
  },
};

let root: ReturnType<typeof createRoot>;
let host: HTMLDivElement;

beforeEach(() => {
  vi.clearAllMocks();
  window.matchMedia = ((query: string) => ({
    matches: false,
    media: query,
    addEventListener() {},
    removeEventListener() {},
  })) as unknown as typeof window.matchMedia;
  vi.mocked(paymentsApi.overview).mockResolvedValue(overview as never);
  vi.mocked(cashApi.sessions).mockResolvedValue({ sessions: [] });
});

afterEach(() => {
  act(() => root?.unmount());
  host?.remove();
});

it('requests the payment overview only once when the cash station is available', async () => {
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  await act(async () => {
    root.render(
      <SessionPermissions.Provider value={['payment:write']}>
        <AdminPayments eventId="ev" />
      </SessionPermissions.Provider>,
    );
  });
  expect(host.textContent).toContain('Veranstaltungsmodus: Kasse');
  expect(host.textContent).toContain('Soll (fakturiert)');
  expect(paymentsApi.overview).toHaveBeenCalledTimes(1);
  expect(paymentsApi.overview).toHaveBeenCalledWith(
    'ev',
    expect.any(AbortSignal),
  );
});

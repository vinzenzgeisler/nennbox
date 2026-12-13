// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { PaymentOverview } from '@nennbox/contracts';
import { MobilePaymentsOverview } from './MobilePaymentsOverview.js';
import { PaymentOverviewSchema } from '@nennbox/contracts';

let root: ReturnType<typeof createRoot>;
let host: HTMLDivElement;
const onOpen = vi.fn();
const data: PaymentOverview = PaymentOverviewSchema.parse({
  currency: 'EUR',
  activeMethods: { transfer: true, online: true, onsite: true },
  totals: {
    invoicedCents: 5000,
    receivedCents: 3000,
    openCents: 2000,
    openCount: 1,
    overdueCents: 0,
    overdueCount: 0,
    refundsOpenCents: 0,
    refundsOpenCount: 0,
    refundedCents: 500,
  },
  attention: {
    failedRefunds: 0,
    expiredCheckouts: 0,
    pendingCheckouts: 0,
    overdueInvoices: 0,
    unassignedBankLines: 0,
  },
  byMethod: [
    { method: 'transfer', count: 2, cents: 3500 },
    { method: 'cash', count: 1, cents: -500 },
  ],
  inflow: [
    { date: '2026-12-12', cents: 3500 },
    { date: '2026-12-11', cents: -500 },
  ],
});
beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  window.history.replaceState(
    { paymentNav: 'keep' },
    '',
    '/app?eventId=event&paymentSection=overview',
  );
  host = document.createElement('div');
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  vi.clearAllMocks();
  vi.unstubAllGlobals();
});
function mount(overview = data) {
  act(() =>
    root.render(
      <MobilePaymentsOverview data={overview} canBook onOpen={onOpen} />,
    ),
  );
}
function button(label: string) {
  return [...host.querySelectorAll('button')].find((item) =>
    item.textContent?.includes(label),
  )!;
}
async function traverse(action: () => void) {
  await act(async () => {
    const popped = new Promise<void>((resolve) =>
      window.addEventListener('popstate', () => resolve(), { once: true }),
    );
    action();
    await popped;
  });
}
it('opens grouped methods and daily inflow without calling the payment-area navigator', async () => {
  mount();
  expect(host.textContent).not.toContain('2 Zahlungen');
  act(() => button('Auswertung').click());
  expect(host.querySelector('h2')?.textContent).toBe('Auswertung');
  expect(host.textContent).toContain('Nach Zahlungsart');
  expect(host.textContent).toContain('Überweisung');
  expect(host.textContent).toContain('2 Zahlungen');
  expect(host.textContent).toContain('35,00');
  expect(host.textContent).toContain('-5,00');
  expect(host.textContent).toContain('Zahlungseingang pro Tag');
  expect(host.textContent).toContain('12. Dezember 2026');
  expect(host.querySelector('table')).toBeNull();
  expect(host.querySelectorAll('.nb-mgroup')).toHaveLength(2);
  expect(window.history.state.paymentNav).toBe('keep');
  expect(window.location.search).toContain('paymentSection=overview');
  expect(onOpen).not.toHaveBeenCalled();
  await traverse(() => button('Zurück zum Zahlungsüberblick').click());
  expect(host.textContent).toContain('Offene Posten');
  await traverse(() => window.history.forward());
  expect(host.textContent).toContain('2 Zahlungen');
  await traverse(() => window.history.back());
  expect(host.querySelector('h2')?.textContent).not.toBe('Auswertung');
});
it('shows explicit empty states in both analysis groups', () => {
  mount({ ...data, byMethod: [], inflow: [] });
  act(() => button('Auswertung').click());
  expect(
    host.textContent?.match(/Noch keine Zahlungen eingegangen/g),
  ).toHaveLength(2);
});
it('does not inherit another event’s analysis', () => {
  window.history.replaceState(
    null,
    '',
    '/app?eventId=event&paymentAnalysis=other',
  );
  mount();
  expect(host.textContent).toContain('Offene Posten');
});

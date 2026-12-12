// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { PaymentOverview, Receivable } from '@nennbox/contracts';
import { SessionPermissions } from '../shell/SessionPermissions.js';
import { MobilePaymentsOverview } from './MobilePaymentsOverview.js';
import { MobileInvoiceSummary } from './MobileInvoiceSummary.js';
import { PaymentsReceivables } from './PaymentsReceivables.js';
import { ReceivableDrawer } from './ReceivableDrawer.js';
import { paymentsApi } from './paymentsApi.js';

vi.mock('./paymentsApi.js', () => ({
  paymentsApi: { receivables: vi.fn(), detail: vi.fn(), bulk: vi.fn() },
}));
(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;
const invoice = {
  invoiceId: 'inv',
  paymentReference: 'RF123',
  payer: { name: 'Miriam Keller', email: 'miriam@example.test' },
  status: 'open',
  currency: 'EUR',
  totalCents: 12000,
  paidCents: 0,
  openCents: 12000,
  dueAt: '2026-11-25',
  overdueDays: 16,
  entries: [{ id: 'entry-32', driverName: 'Miriam Keller', startNumber: '32' }],
  eventId: 'ev',
} as Receivable;
let root: ReturnType<typeof createRoot>;
let host: HTMLDivElement;
beforeEach(() => {
  vi.clearAllMocks();
  window.matchMedia = vi.fn().mockReturnValue({
    matches: true,
    addEventListener() {},
    removeEventListener() {},
  });
  HTMLDialogElement.prototype.showModal = function () {
    this.setAttribute('open', '');
  };
  HTMLDialogElement.prototype.close = function () {
    this.removeAttribute('open');
  };
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  vi.mocked(paymentsApi.receivables).mockResolvedValue({
    items: [invoice],
    total: 1,
    summary: { openCents: 12000, overdueCount: 1 },
    activeMethods: { transfer: true, online: false, onsite: false },
  } as never);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});
async function mount(node: React.ReactNode) {
  await act(async () => {
    root.render(
      <SessionPermissions.Provider value={['payment:write']}>
        {node}
      </SessionPermissions.Provider>,
    );
  });
}

it('groups overview figures and destinations without adding a permanent main action', async () => {
  const onOpen = vi.fn();
  const data = {
    currency: 'EUR',
    totals: {
      invoicedCents: 20000,
      receivedCents: 8000,
      openCents: 12000,
      openCount: 1,
      overdueCents: 12000,
      overdueCount: 1,
      refundsOpenCents: 0,
      refundsOpenCount: 0,
    },
    attention: {
      failedRefunds: 0,
      expiredCheckouts: 0,
      pendingCheckouts: 0,
      unassignedBankLines: 2,
    },
  } as PaymentOverview;
  await mount(<MobilePaymentsOverview data={data} canBook onOpen={onOpen} />);
  expect(host.querySelectorAll('.nb-pay-group')).toHaveLength(1);
  expect(host.querySelector('.nb-detail-action-bar')).toBeNull();
  act(() =>
    [...host.querySelectorAll<HTMLButtonElement>('.nb-mrow-main')]
      .find((b) => b.textContent?.startsWith('Buchungen'))!
      .click(),
  );
  expect(onOpen).toHaveBeenCalledWith('journal');
  act(() =>
    [...host.querySelectorAll<HTMLButtonElement>('.nb-mrow-main')]
      .find((b) => b.textContent?.startsWith('Überfällige'))!
      .click(),
  );
  expect(onOpen).toHaveBeenCalledWith('receivables', 'overdue');
});

it('heads the invoice with its open amount and separates contact from the overdue pill', async () => {
  await mount(<MobileInvoiceSummary invoice={invoice} />);
  expect(host.querySelector('h3')?.textContent).toContain('120,00');
  expect(host.textContent).toContain('16 Tage überfällig');
  expect(host.textContent).toContain('miriam@example.test');
  expect(host.textContent).toContain('RF123');
  const entry = host.querySelector<HTMLAnchorElement>('.nb-invoice-entry')!;
  expect(entry.textContent).toContain('32 Miriam Keller');
  expect(entry.getAttribute('href')).toBe('/app?eventId=ev&entryId=entry-32');
  expect(entry.querySelector('svg')).not.toBeNull();
});

it('offers the reminder main action only in the overdue open-items filter', async () => {
  await mount(<PaymentsReceivables eventId="ev" />);
  expect(host.querySelector('.nb-detail-action-bar')).toBeNull();
  await mount(
    <PaymentsReceivables key="overdue" eventId="ev" initialFilter="overdue" />,
  );
  expect(host.querySelector('.nb-detail-action-bar')?.textContent).toBe(
    'Überfällige erinnern',
  );
  const remove = host.querySelector<HTMLButtonElement>(
    '[aria-label="Filter entfernen: Überfällig oder Teilbezahlt"]',
  )!;
  await act(async () => remove.click());
  expect(host.querySelector('.nb-detail-action-bar')).toBeNull();
});

it('asks before the overdue reminders are sent', async () => {
  vi.mocked(paymentsApi.bulk).mockResolvedValue({
    ok: true,
    results: [{ invoiceId: 'inv', outcome: 'done' }],
  } as never);
  await mount(<PaymentsReceivables eventId="ev" initialFilter="overdue" />);
  await act(async () =>
    host
      .querySelector<HTMLButtonElement>('.nb-detail-action-bar button')!
      .click(),
  );
  expect(paymentsApi.bulk).not.toHaveBeenCalled();
  const confirm = [
    ...document.querySelectorAll<HTMLButtonElement>('button'),
  ].find((button) => button.textContent === 'Erinnerungen senden')!;
  await act(async () => confirm.click());
  expect(paymentsApi.bulk).toHaveBeenCalledWith('ev', {
    action: 'remind',
    invoiceIds: ['inv'],
  });
});

it('hides empty invoice ledger and reminder sections on compact touch', async () => {
  vi.mocked(paymentsApi.detail).mockResolvedValue({
    receivable: invoice,
    ledger: [],
    reminders: [],
    nextReminderLevel: 1,
    activeMethods: { transfer: true, online: false, onsite: false },
  } as never);
  await mount(
    <ReceivableDrawer invoiceId="inv" onClose={vi.fn()} onChanged={vi.fn()} />,
  );
  expect(host.textContent).not.toContain('Buchungen dieser Rechnung');
  expect(host.textContent).not.toContain('Noch keine Buchungen');
  expect(host.querySelectorAll('.nb-pay-invoice-actions button')).toHaveLength(
    3,
  );
});

it('retains the payment reference and already-paid amount for partial invoices', async () => {
  await mount(
    <MobileInvoiceSummary invoice={{ ...invoice, paidCents: 5000 }} />,
  );
  expect(host.textContent).toContain('RF123');
  expect(host.textContent).toContain('Bereits bezahlt50,00');
});

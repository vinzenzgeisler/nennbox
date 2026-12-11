// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, expect, it, vi } from 'vitest';
import { SessionPermissions } from '../shell/SessionPermissions.js';
import { PaymentsOverview } from './PaymentsOverview.js';
import { paymentsApi } from './paymentsApi.js';

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock('./paymentsApi.js', () => ({ paymentsApi: { overview: vi.fn() } }));

const data = (transfer: boolean) =>
  ({
    currency: 'EUR',
    activeMethods: { transfer, online: false, onsite: false },
    totals: {
      invoicedCents: 0,
      receivedCents: 0,
      openCents: 0,
      openCount: 0,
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
      unassignedBankLines: 2,
    },
  }) as never;
let root: ReturnType<typeof createRoot>;
let host: HTMLDivElement;
afterEach(() => {
  act(() => root?.unmount());
  host?.remove();
});
async function mount(permissions: string[], transfer: boolean) {
  vi.mocked(paymentsApi.overview).mockResolvedValue(data(transfer));
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  const onOpen = vi.fn();
  await act(async () => {
    root.render(
      <SessionPermissions.Provider value={permissions}>
        <PaymentsOverview eventId="ev" onOpen={onOpen} />
      </SessionPermissions.Provider>,
    );
  });
  return onOpen;
}
const open = () =>
  [...host.querySelectorAll('button')].find(
    (b) => b.textContent === 'Kontoauszug öffnen',
  );

it('points to the statement for payment:write, also after bank transfer was switched off', async () => {
  for (const transfer of [true, false]) {
    const onOpen = await mount(['payment:write'], transfer);
    expect(host.textContent).toContain('2 Zahlungseingänge');
    await act(async () => open()!.click());
    expect(onOpen).toHaveBeenCalledWith('bank');
    act(() => root.unmount());
    host.remove();
  }
});

it('shows no dead link to the statement for roles that may not open it', async () => {
  await mount(['payment:read'], true);
  expect(host.textContent).not.toContain('Kontoauszug öffnen');
  expect(host.textContent).not.toContain(
    'Zahlungseingänge aus dem Kontoauszug',
  );
});

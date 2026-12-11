// @vitest-environment jsdom
import { expect, it, vi } from 'vitest';
import {
  AdminPayments,
  SessionPermissions,
  buttons,
  click,
  host,
  mount,
  paymentsApi,
} from './CashStation.test-helpers.js';

vi.mock('./BankStatements.js', () => ({
  BankStatements: ({ importEnabled }: { importEnabled?: boolean }) => (
    <p>{importEnabled ? 'Bank mit Import' : 'Bank ohne Import'}</p>
  ),
}));

const overview = (transfer: boolean, unassignedBankLines: number) =>
  vi.mocked(paymentsApi.overview).mockResolvedValue({
    currency: 'EUR',
    activeMethods: { onsite: false, transfer },
    attention: { unassignedBankLines },
  } as never);
const mountAs = (permissions: string[]) =>
  mount(
    <SessionPermissions.Provider value={permissions}>
      <AdminPayments eventId="ev" />
    </SessionPermissions.Provider>,
  );
const hasTab = () =>
  buttons().some((b) => b.textContent?.trim() === 'Kontoauszug');

it('offers the statement tab with bank transfer, including the import', async () => {
  overview(true, 0);
  await mountAs(['payment:write']);
  expect(hasTab()).toBe(true);
  await click('Kontoauszug');
  expect(host.textContent).toContain('Bank mit Import');
});

it('keeps unassigned statement lines reachable after bank transfer was switched off, without the import', async () => {
  overview(false, 3);
  await mountAs(['payment:write']);
  expect(hasTab()).toBe(true);
  await click('Kontoauszug');
  expect(host.textContent).toContain('Bank ohne Import');
});

it('hides the statement tab with transfer off and nothing left to assign', async () => {
  overview(false, 0);
  await mountAs(['payment:write']);
  expect(hasTab()).toBe(false);
});

it('never offers the statement tab to roles without payment:write', async () => {
  overview(true, 5);
  await mountAs(['payment:read']);
  expect(hasTab()).toBe(false);
});

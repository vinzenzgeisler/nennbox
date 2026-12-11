// @vitest-environment jsdom
import { act } from 'react';
import { expect, it, vi } from 'vitest';
import {
  AdminPayments,
  SessionPermissions,
  cashApi,
  click,
  fill,
  host,
  mount,
  paymentsApi,
  root,
  session,
} from './CashStation.test-helpers.js';

it('gates event mode by payment:write and onsite, not by event:write', async () => {
  await mount(
    <SessionPermissions.Provider value={['payment:read']}>
      <AdminPayments eventId="ev" />
    </SessionPermissions.Provider>,
  );
  expect(host.textContent).not.toContain('Veranstaltungsmodus');
  expect(paymentsApi.overview).not.toHaveBeenCalled();
  await act(async () => {
    root.render(
      <SessionPermissions.Provider value={['payment:write']}>
        <AdminPayments eventId="ev" />
      </SessionPermissions.Provider>,
    );
  });
  expect(host.textContent).toContain('Veranstaltungsmodus: Kasse');
  await click('Veranstaltungsmodus: Kasse');
  expect(host.textContent).toContain('Kasse Nord');
  await click('Zur Zahlungsverwaltung');
  expect(host.textContent).toContain('Überblick');
});
it('hides Kasse when onsite is disabled without an open session', async () => {
  vi.mocked(cashApi.sessions).mockResolvedValue({ sessions: [] });
  vi.mocked(paymentsApi.overview).mockResolvedValue({
    currency: 'EUR',
    activeMethods: { onsite: false },
  } as never);
  await mount(
    <SessionPermissions.Provider value={['payment:write']}>
      <AdminPayments eventId="ev" />
    </SessionPermissions.Provider>,
  );
  expect(host.textContent).not.toContain('Veranstaltungsmodus');
});
it('keeps an existing station reachable with onsite disabled, allowing only closure', async () => {
  vi.mocked(cashApi.close).mockResolvedValue({ ok: true, body: session });
  vi.mocked(paymentsApi.overview).mockResolvedValue({
    currency: 'EUR',
    activeMethods: { onsite: false },
  } as never);
  await mount(
    <SessionPermissions.Provider value={['payment:write']}>
      <AdminPayments eventId="ev" />
    </SessionPermissions.Provider>,
  );
  await click('Veranstaltungsmodus: Kasse');
  expect(host.textContent).toContain('Vor-Ort-Zahlung ist deaktiviert');
  expect(paymentsApi.receivables).not.toHaveBeenCalled();
  await click('Kasse abschließen');
  expect(document.querySelector('dialog')!.textContent).toContain(
    'Anfangsbestand',
  );
  await fill('Gezählter Bargeldbestand', '90');
  await click('Gezählten Bestand bestätigen und abschließen');
  expect(cashApi.close).toHaveBeenCalledWith('ev', 's1', 9000);
});
it('lists event-wide closed reports for refund permission without requiring payment write', async () => {
  vi.mocked(cashApi.reports).mockResolvedValue({
    sessions: [
      {
        ...session,
        label: 'Fremde Kasse',
        actor: 'retention:123',
        closedAt: '2026-12-11',
      },
    ],
  });
  await mount(
    <SessionPermissions.Provider value={['payment:refund']}>
      <AdminPayments eventId="ev" />
    </SessionPermissions.Provider>,
  );
  await click('Kassenabschlüsse');
  expect(cashApi.reports).toHaveBeenCalled();
  await click('Fremde Kasse · 11. Dezember 2026');
  expect(document.querySelector('dialog')!.textContent).toContain(
    'retention:123',
  );
});

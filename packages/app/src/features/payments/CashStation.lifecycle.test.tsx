// @vitest-environment jsdom
import { expect, it, vi } from 'vitest';
import {
  CashStation,
  buttons,
  cashApi,
  click,
  fill,
  mount,
  paymentsApi,
  session,
  setCompact,
} from './CashStation.test-helpers.js';

it('opens a named session, rejecting blank labels', async () => {
  vi.mocked(cashApi.sessions).mockResolvedValue({ sessions: [] });
  vi.mocked(cashApi.open).mockResolvedValue({ ok: true, body: session });
  await mount(<CashStation eventId="ev" currency="EUR" />);
  await click('Kasse öffnen');
  expect(
    buttons().find((b) => b.textContent === 'Kassensitzung öffnen')!.disabled,
  ).toBe(true);
  await fill('Bezeichnung der Kassensitzung', ' Frühschicht ');
  await click('Kassensitzung öffnen');
  expect(cashApi.open).toHaveBeenCalledWith('ev', 'Frühschicht', 0);
});
it('requires a valid counted balance and explicitly confirms zero with difference on mobile', async () => {
  setCompact(true);
  vi.mocked(cashApi.close).mockResolvedValue({ ok: true, body: session });
  await mount(<CashStation eventId="ev" currency="EUR" />);
  await click('Kasse abschließen');
  const confirm = () =>
    buttons().find(
      (b) => b.textContent === 'Gezählten Bestand bestätigen und abschließen',
    )!;
  expect(confirm().disabled).toBe(true);
  await fill('Gezählter Bargeldbestand', '-5');
  expect(confirm().disabled).toBe(true);
  await fill('Gezählter Bargeldbestand', '0');
  expect(document.querySelector('dialog')!.textContent).toContain('− Soll');
  expect(confirm().disabled).toBe(false);
  await click('Gezählten Bestand bestätigen und abschließen');
  expect(cashApi.close).toHaveBeenCalledExactlyOnceWith('ev', 's1', 0);
});
it('shows frozen closed report values without booking or close controls', async () => {
  vi.mocked(cashApi.sessions).mockResolvedValue({
    sessions: [
      {
        ...session,
        closedAt: '2026-12-11',
        countedCashCents: 8900,
        differenceCents: -100,
      },
    ],
  });
  await mount(<CashStation eventId="ev" currency="EUR" />);
  expect(paymentsApi.receivables).not.toHaveBeenCalled();
  await click('Kasse Nord · Abgeschlossen');
  const dialog = document.querySelector('dialog')!;
  expect(dialog.textContent).toContain('89,00');
  expect(dialog.textContent).toContain('-1,00');
  expect(dialog.querySelector('input')).toBeNull();
  expect(dialog.textContent).not.toContain('abschließen');
});
it('validates and sends opening float in integer cents', async () => {
  vi.mocked(cashApi.sessions).mockResolvedValue({ sessions: [] });
  vi.mocked(cashApi.open).mockResolvedValue({ ok: true, body: session });
  await mount(<CashStation eventId="ev" currency="EUR" />);
  await click('Kasse öffnen');
  await fill('Bezeichnung der Kassensitzung', 'Nord');
  await fill('Anfangsbestand (Wechselgeld)', '-1');
  expect(
    buttons().find((b) => b.textContent === 'Kassensitzung öffnen')!.disabled,
  ).toBe(true);
  await fill('Anfangsbestand (Wechselgeld)', '20,50');
  await click('Kassensitzung öffnen');
  expect(cashApi.open).toHaveBeenCalledWith('ev', 'Nord', 2050);
});
it('separates opening float from net revenue in reports and includes pre-close corrections', async () => {
  vi.mocked(cashApi.sessions).mockResolvedValue({
    sessions: [
      {
        ...session,
        payments: [
          {
            id: 'p1',
            invoiceId: 'inv-1',
            reference: 'NB-123',
            method: 'cash',
            amountCents: 9000,
            reversedCents: -2000,
            occurredAt: '2026-12-11',
          },
        ],
      },
    ],
  });
  await mount(<CashStation eventId="ev" currency="EUR" />);
  await click('Kassenbericht');
  const report = document.querySelector('dialog')!;
  const value = (label: string) =>
    [...report.querySelectorAll('dt')].find(
      (item) => item.textContent === label,
    )?.nextElementSibling?.textContent;
  expect(value('Anfangsbestand (Wechselgeld)')).toContain('20,00');
  expect(value('Bar-Soll (inkl. Anfangsbestand)')).toContain('90,00');
  expect(value('Einnahmen gesamt (netto)')).toContain('110,00');
  expect(report.textContent).toContain('Korrektur: -20,00');
});

it('leaves the compact cash title to the shell while keeping the section named', async () => {
  setCompact(true);
  await mount(<CashStation eventId="ev" currency="EUR" />);
  expect(
    [...document.querySelectorAll('h2')].some(
      (heading) => heading.textContent === 'Kasse',
    ),
  ).toBe(false);
  expect(document.querySelector('section[aria-label="Kasse"]')).not.toBeNull();
});
it('keeps the desktop cash section heading', async () => {
  await mount(<CashStation eventId="ev" currency="EUR" />);
  expect(
    [...document.querySelectorAll('h2')].some(
      (heading) => heading.textContent === 'Kasse',
    ),
  ).toBe(true);
});

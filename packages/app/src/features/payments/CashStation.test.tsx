// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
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

let root: ReturnType<typeof createRoot>;
let host: HTMLDivElement;
let compact = false;
const session: CashSession = {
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
async function mount(node: React.ReactNode) {
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  await act(async () => {
    root.render(node);
  });
}
const buttons = () => [
  ...document.querySelectorAll<HTMLButtonElement>('button'),
];
async function click(text: string) {
  const button = buttons().find((item) => item.textContent?.trim() === text);
  expect(button, text).toBeTruthy();
  await act(async () => {
    button!.click();
  });
}
async function fill(label: string, value: string) {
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
it.each([false, true])(
  'books the exact balance once and offers receipt; compact=%s',
  async (phone) => {
    compact = phone;
    vi.mocked(cashApi.book).mockResolvedValue({
      ok: true,
      body: { paymentId: 'p1' },
    });
    vi.mocked(downloadFile).mockResolvedValue(true);
    await mount(<CashStation eventId="ev" currency="EUR" />);
    await act(async () => {
      buttons()
        .find((b) => b.textContent?.includes('Max Muster'))!
        .click();
    });
    const dialog = document.querySelector('dialog')!;
    expect(dialog.classList.contains('nb-bottom-sheet')).toBe(phone);
    await click('Barzahlung bestätigen');
    expect(cashApi.book).toHaveBeenCalledExactlyOnceWith(
      'ev',
      's1',
      'inv-1',
      'cash',
      9000,
    );
    expect(document.querySelector('dialog')).toBeNull();
    expect(host.textContent).toContain('Zahlung gebucht.');
    await click('Letzten Beleg herunterladen');
    expect(downloadFile).toHaveBeenCalledWith(
      '/admin/payments/p1/receipt.pdf',
      'Zahlungsbeleg.pdf',
    );
  },
);
it('offers card from onsite and keeps conflicts visible without success', async () => {
  compact = true;
  vi.mocked(cashApi.book).mockResolvedValue({
    ok: false,
    message: 'Der Stand hat sich geändert.',
  });
  await mount(<CashStation eventId="ev" currency="EUR" />);
  await act(async () => {
    buttons()
      .find((b) => b.textContent?.includes('Max Muster'))!
      .click();
  });
  await act(async () => {
    const select = document.querySelector('select')!;
    select.value = 'card';
    select.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await click('Kartenzahlung bestätigen');
  expect(cashApi.book).toHaveBeenCalledWith('ev', 's1', 'inv-1', 'card', 9000);
  expect(document.querySelector('dialog')!.textContent).toContain(
    'Der Stand hat sich geändert.',
  );
  expect(host.textContent).not.toContain('Zahlung gebucht.');
});
it('searches parsed QR references through the receivables helper', async () => {
  await mount(<CashStation eventId="ev" currency="EUR" />);
  await fill(
    'Name, Startnummer, Referenz oder QR-Inhalt',
    '{"paymentReference":"NB-123"}',
  );
  expect(paymentsApi.receivables).toHaveBeenLastCalledWith(
    'ev',
    expect.objectContaining({ search: 'NB-123', scope: 'open' }),
    expect.any(AbortSignal),
  );
});
it('requires a valid counted balance and explicitly confirms zero with difference on mobile', async () => {
  compact = true;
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
it('parses supported scanner input without treating opaque URLs as references', () => {
  expect(cashSearchText(' 12 ')).toBe('12');
  expect(
    cashSearchText('https://example.test/app?eventId=ev&entryId=entry-123'),
  ).toBe('entry-123');
  expect(cashSearchText('https://example.test/pay?reference=NB-2')).toBe(
    'NB-2',
  );
  expect(cashSearchText('{"startNumber":"44"}')).toBe('44');
  expect(cashSearchText('https://example.test/portal/secret')).toBe(
    'https://example.test/portal/secret',
  );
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

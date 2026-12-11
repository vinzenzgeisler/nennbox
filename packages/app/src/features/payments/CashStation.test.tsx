// @vitest-environment jsdom
import { act } from 'react';
import { expect, it, vi } from 'vitest';
import {
  CashStation,
  buttons,
  cashApi,
  cashSearchText,
  click,
  downloadFile,
  fill,
  host,
  mount,
  paymentsApi,
  setCompact,
} from './CashStation.test-helpers.js';

it.each([false, true])(
  'books the exact balance once and offers receipt; compact=%s',
  async (phone) => {
    setCompact(phone);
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
  setCompact(true);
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

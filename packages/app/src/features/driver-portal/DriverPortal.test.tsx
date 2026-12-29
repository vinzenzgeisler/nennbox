// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DriverPortal } from './DriverPortal.js';
import type { View } from './driverPortalTypes.js';

const view: View = {
  eventName: 'Testfahrt',
  startsOn: '2027-05-01',
  endsOn: '2027-05-02',
  entries: ['one', 'two'].map((id) => ({
    id,
    driverName: 'Test Fahrer',
    className: 'Touring',
    status: 'accepted',
    statusCategory: 'accepted',
    statusLabelDe: 'Angenommen',
    waitlistPosition: null,
    notes: [],
    startNumber: null,
    vehicle: 'Auto',
    documents: [],
    values: { phone: '123', city: 'Berlin' },
  })),
  messages: [],
  payment: null,
  changeRights: { phone: 'free', city: 'free' },
};
let root: Root;
let container: HTMLDivElement;
const fetchMock = vi.fn<typeof fetch>();
const response = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  // Independent ticket/config requests must not consume portal-session fixtures.
  vi.stubGlobal(
    'fetch',
    vi.fn((url: RequestInfo | URL, init?: RequestInit) => {
      if (String(url) === '/auth/config')
        return Promise.resolve(response({ previewMailbox: false }));
      if (String(url).startsWith('/public/driver-portal/tickets'))
        return Promise.resolve(response({ tickets: [] }));
      return fetchMock(url, init);
    }),
  );
  fetchMock.mockReset();
  history.replaceState(null, '', '/fahrer#token=original-link');
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
});
afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
});
async function render() {
  await act(async () => root.render(<DriverPortal eventSlug="test" />));
}
async function click(text: string) {
  const button = [...container.querySelectorAll('button')].find(
    (node) => node.textContent === text,
  );
  expect(button).toBeTruthy();
  await act(async () => button!.click());
}
describe('DriverPortal access', () => {
  it.each([400, 401, 403, 404, 410, 422, 429])(
    'classifies redeem %s as an invalid link',
    async (status) => {
      fetchMock.mockResolvedValue(response({}, status));
      await render();
      expect(container.textContent).toContain('Link nicht mehr gültig');
      expect(container.textContent).not.toContain('Technischer Fehler');
    },
  );
  it.each([500, 503, 'network'])(
    'preserves and retries the link after %s',
    async (failure) => {
      if (failure === 'network')
        fetchMock.mockRejectedValueOnce(new TypeError('offline'));
      else fetchMock.mockResolvedValueOnce(response({}, Number(failure)));
      fetchMock
        .mockResolvedValueOnce(response({}))
        .mockResolvedValueOnce(response(view));
      await render();
      expect(container.textContent).toContain('Technischer Fehler');
      expect(location.hash).toBe('#token=original-link');
      await click('Erneut laden');
      expect(container.textContent).toContain('Testfahrt');
      expect(JSON.parse(String(fetchMock.mock.calls[1]![1]!.body))).toEqual({
        token: 'original-link',
      });
      expect(location.hash).toBe('');
    },
  );
  it.each([401, 500, 'network'])(
    'retries only loading after successful redemption and load failure %s',
    async (failure) => {
      fetchMock.mockResolvedValueOnce(response({}));
      if (failure === 'network')
        fetchMock.mockRejectedValueOnce(new TypeError('offline'));
      else fetchMock.mockResolvedValueOnce(response({}, Number(failure)));
      fetchMock.mockResolvedValueOnce(response(view));
      await render();
      expect(container.textContent).toContain('Technischer Fehler');
      expect(container.textContent).not.toContain('Link nicht mehr gültig');
      await click('Erneut laden');
      expect(fetchMock.mock.calls.map(([url]) => url)).toEqual([
        '/public/driver-portal/redeem',
        '/public/driver-portal',
        '/public/driver-portal',
      ]);
      expect(container.textContent).toContain('Testfahrt');
    },
  );
  it.each([404, 401])(
    'shows technical load failures without a token, but offers the request form for a missing session (%s)',
    async (missing) => {
      history.replaceState(null, '', '/fahrer');
      fetchMock
        .mockResolvedValueOnce(response({}, 503))
        .mockResolvedValueOnce(response({}, missing));
      await render();
      expect(container.textContent).toContain('Technischer Fehler');
      await click('Erneut laden');
      expect(container.textContent).toContain('Persönlichen Link anfordern');
      expect(container.textContent).not.toContain('Technischer Fehler');
      expect(container.querySelector('input[type="email"]')).not.toBeNull();
    },
  );
  it('ignores in-page anchors but opens a new access link from the hash', async () => {
    fetchMock
      .mockResolvedValueOnce(response({}))
      .mockResolvedValueOnce(response(view));
    await render();
    expect(container.textContent).toContain('Testfahrt');
    expect(fetchMock).toHaveBeenCalledTimes(2);
    await act(async () => {
      history.replaceState(null, '', '/fahrer#aenderungen');
      window.dispatchEvent(new HashChangeEvent('hashchange'));
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(container.textContent).toContain('Testfahrt');
    fetchMock
      .mockResolvedValueOnce(response({}))
      .mockResolvedValueOnce(response(view));
    await act(async () => {
      history.replaceState(null, '', '/fahrer#token=second-link');
      window.dispatchEvent(new HashChangeEvent('hashchange'));
    });
    expect(fetchMock).toHaveBeenCalledTimes(4);
    expect(JSON.parse(String(fetchMock.mock.calls[2]![1]!.body))).toEqual({
      token: 'second-link',
    });
  });
  it('shows the request form directly when the first visit has no session', async () => {
    history.replaceState(null, '', '/fahrer');
    fetchMock.mockResolvedValueOnce(
      response({ error: 'Link unavailable' }, 404),
    );
    await render();
    const label = [...container.querySelectorAll('label')].find((item) =>
      item.textContent?.includes('E-Mail-Adresse'),
    );
    expect(label).toBeDefined();
    expect(container.querySelector('input[type="email"]')).not.toBeNull();
    expect(container.textContent).not.toContain('Technischer Fehler');
  });
});

describe('link request', () => {
  it('confirms the address, throttles resending and returns to the form', async () => {
    vi.useFakeTimers();
    try {
      history.replaceState(null, '', '/fahrer');
      fetchMock
        .mockResolvedValueOnce(response({ error: 'Link unavailable' }, 404))
        .mockResolvedValueOnce(response({ error: 'Link unavailable' }, 404))
        .mockResolvedValue(response({ ok: true }, 202));
      await render();
      const input = container.querySelector<HTMLInputElement>(
        'input[type="email"]',
      )!;
      await act(async () => {
        const setter = Object.getOwnPropertyDescriptor(
          HTMLInputElement.prototype,
          'value',
        )!.set!;
        setter.call(input, 'tom@example.test');
        input.dispatchEvent(new Event('input', { bubbles: true }));
      });
      await act(async () =>
        container
          .querySelector('form')!
          .dispatchEvent(
            new Event('submit', { bubbles: true, cancelable: true }),
          ),
      );
      expect(container.textContent).toContain('tom@example.test');
      const resend = () =>
        [...container.querySelectorAll('button')].find((node) =>
          node.textContent?.startsWith('Erneut schicken in')
            ? true
            : node.textContent === 'Link erneut schicken',
        )!;
      expect(resend().disabled).toBe(true);
      expect(resend().textContent).toBe('Erneut schicken in 1:00');
      await act(async () => vi.advanceTimersByTimeAsync(60_000));
      expect(resend().textContent).toBe('Link erneut schicken');
      expect(resend().disabled).toBe(false);
      await click('versuche es mit einer anderen Adresse');
      expect(container.querySelector('input[type="email"]')).not.toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('payment return', () => {
  it('refreshes a pending ledger after the webhook arrives and stops after settlement', async () => {
    vi.useFakeTimers();
    try {
      history.replaceState(null, '', '/fahrer?payment=return');
      const payment = {
        status: 'open',
        totalCents: 4200,
        paidCents: 0,
        checkoutPending: true,
        onlinePayable: true,
        currency: 'EUR',
        paymentReference: 'TEST',
        accountName: null,
        iban: null,
        bic: null,
      };
      fetchMock
        .mockResolvedValueOnce(response({ ...view, payment }))
        .mockResolvedValue(
          response({
            ...view,
            payment: {
              ...payment,
              status: 'paid',
              paidCents: 4200,
              checkoutPending: false,
              onlinePayable: false,
            },
          }),
        );
      await render();
      expect(container.textContent).toContain('Noch offen');
      await act(async () => {
        await vi.advanceTimersByTimeAsync(2500);
      });
      expect(container.textContent).toContain('Bezahlt');
      await act(async () => {
        await vi.advanceTimersByTimeAsync(30000);
      });
      expect(fetchMock).toHaveBeenCalledTimes(2);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('driver portal payment', () => {
  const payment = {
    status: 'open',
    totalCents: 4200,
    paidCents: 0,
    onlinePayable: true,
    checkoutPending: false,
    currency: 'EUR',
    paymentReference: 'RF18 0000 0000',
    accountName: null,
    iban: null,
    bic: null,
  };
  const portal = (override: Partial<typeof payment>) =>
    fetchMock.mockImplementation(async (url) =>
      String(url).endsWith('/redeem')
        ? response({})
        : response({ ...view, payment: { ...payment, ...override } }),
    );
  const text = () => container.textContent!.replace(/\u00a0/g, ' ');

  it('shows the amount in the shared German format and offers to pay now', async () => {
    portal({});
    await render();
    expect(text()).toContain('42,00 €');
    expect(text()).toContain('Jetzt online bezahlen');
    expect(text()).not.toContain('Zahlung abbrechen');
  });

  it('offers to resume or cancel an unfinished online payment, and cancelling asks the server then refreshes', async () => {
    portal({ checkoutPending: true });
    await render();
    expect(text()).toContain('Zahlung fortsetzen');
    fetchMock.mockClear();
    fetchMock.mockImplementation(async (url) =>
      String(url).endsWith('/payment/cancel')
        ? response({ cancelled: true })
        : response({
            ...view,
            payment: { ...payment, checkoutPending: false },
          }),
    );
    await click('Zahlung abbrechen');
    const cancel = fetchMock.mock.calls.find(([url]) =>
      String(url).endsWith('/payment/cancel'),
    );
    expect(cancel?.[1]?.method).toBe('POST');
    expect(text()).toContain('Die Online-Zahlung wurde abgebrochen');
    expect(text()).not.toContain('Zahlung abbrechen');
    expect(text()).toContain('Jetzt online bezahlen');
  });

  it('tells the driver when cancelling did not work instead of failing silently', async () => {
    portal({ checkoutPending: true });
    await render();
    fetchMock.mockImplementation(async (url) =>
      String(url).endsWith('/payment/cancel')
        ? response({ error: 'Unavailable' }, 503)
        : response({ ...view, payment: { ...payment, checkoutPending: true } }),
    );
    await click('Zahlung abbrechen');
    expect(text()).toContain('Die Zahlung konnte nicht abgebrochen werden');
  });

  it('renders an English failure notice with the error tone and a success notice without it', async () => {
    history.replaceState(null, '', '/fahrer?lang=en#token=original-link');
    portal({ checkoutPending: true });
    await render();
    fetchMock.mockImplementation(async (url) =>
      String(url).endsWith('/payment/cancel')
        ? response({ error: 'Unavailable' }, 503)
        : response({ ...view, payment: { ...payment, checkoutPending: true } }),
    );
    await click('Cancel payment');
    const banner = container.querySelector('.nb-banner')!;
    expect(banner.textContent).toContain('Payment could not be cancelled');
    expect(banner.classList.contains('nb-banner-error')).toBe(true);
    expect(banner.getAttribute('role')).toBe('alert');
  });

  it('hides the pay button when the event has no online payment', async () => {
    portal({ onlinePayable: false });
    await render();
    expect(text()).not.toContain('Jetzt online bezahlen');
    expect(text()).toContain('RF18 0000 0000');
  });
});

describe('participant information', () => {
  const portalEntry = (override: Partial<View['entries'][number]>) => {
    fetchMock.mockImplementation(async (url) =>
      String(url).endsWith('/redeem')
        ? response({})
        : response({
            ...view,
            entries: [{ ...view.entries[0]!, ...override }],
          }),
    );
  };
  it('shows the pinned workflow label, waitlist class and position, and safely renders driver notes', async () => {
    portalEntry({
      status: 'custom-wait',
      statusCategory: 'waitlisted',
      statusLabelDe: 'Warten auf einen Startplatz',
      waitlistPosition: 3,
      notes: [
        {
          id: 'note',
          body: 'Bitte Lizenz mitbringen.\n<script>alert(1)</script>',
          createdAt: '2026-12-01T10:00:00Z',
        },
      ],
    });
    await render();
    expect(container.textContent).toContain('Warten auf einen Startplatz');
    expect(container.textContent).toContain('Warteliste (Touring): Platz 3');
    expect(container.textContent).toContain('Bitte Lizenz mitbringen.');
    expect(container.textContent).not.toContain('custom-wait');
    expect(container.querySelector('script')).toBeNull();
  });
  it('uses a localized category fallback and does not fabricate a missing waitlist position', async () => {
    portalEntry({
      status: 'custom-wait',
      statusCategory: 'waitlisted',
      statusLabelDe: null,
      waitlistPosition: null,
    });
    await render();
    expect(container.textContent).toContain('Warteliste');
    expect(container.textContent).toContain('Position wird noch ermittelt');
    expect(container.textContent).not.toContain('custom-wait');
    expect(container.textContent).not.toContain('Hinweise vom Veranstalter');
  });
  it('uses the pinned category for controls even when the raw key collides with withdrawn', async () => {
    portalEntry({
      status: 'withdrawn',
      statusCategory: 'accepted',
      statusLabelDe: 'Startberechtigt',
      waitlistPosition: 4,
    });
    await render();
    expect(container.textContent).toContain('Startberechtigt');
    expect(container.textContent).toContain('Nennung zurückziehen');
    expect(container.textContent).not.toContain('Warteliste (');
  });
  it('hides editing and withdrawal for a custom withdrawn status', async () => {
    portalEntry({
      status: 'custom-gone',
      statusCategory: 'withdrawn',
      statusLabelDe: 'Abgemeldet',
    });
    await render();
    expect(container.textContent).toContain('Abgemeldet');
    expect(container.textContent).not.toContain('Nennung zurückziehen');
    expect(container.textContent).not.toContain('Angaben korrigieren');
  });
});

describe('reduced erasure access after reload', () => {
  it('loads only the erasure offer, without entry details or payment', async () => {
    history.replaceState(null, '', '/fahrer');
    fetchMock
      .mockResolvedValueOnce(response({}, 404))
      .mockResolvedValueOnce(
        response({ healthErasureOnly: true, entries: [{ id: 'one' }] }),
      );
    await render();
    expect(container.textContent).toContain('Gesundheitsdaten löschen');
    expect(container.textContent).not.toContain('Test Fahrer');
    expect(container.textContent).not.toContain('Persönlichen Link anfordern');
    expect(container.querySelector('.driver-portal-nav')).toBeNull();
    expect(
      vi
        .mocked(fetch)
        .mock.calls.some(([url]) => String(url).includes('/tickets')),
    ).toBe(false);
    expect(fetchMock.mock.calls.map(([url]) => url)).toEqual([
      '/public/driver-portal',
      '/public/driver-portal/health-erasure',
    ]);
  });
});

describe('participant section navigation (#362)', () => {
  it('greets the driver and changes sections without redeeming or reloading the session', async () => {
    fetchMock
      .mockResolvedValueOnce(response({}))
      .mockResolvedValue(response(view));
    await render();
    const main = container.querySelector('.nb-participant-main')!;
    expect(main.querySelector('h1')?.textContent).toBe('Hallo Test');
    expect(
      container.querySelector('.nb-participant-tabs [aria-current]')
        ?.textContent,
    ).toBe('Übersicht');
    const calls = fetchMock.mock.calls.length;
    await act(async () => {
      history.replaceState(null, '', '/fahrer#portal-settings');
      window.dispatchEvent(new HashChangeEvent('hashchange'));
    });
    expect(
      container.querySelector('.nb-participant-tabs [aria-current]')
        ?.textContent,
    ).toBe('Einstellungen');
    expect(
      [...main.querySelectorAll('h1')]
        .find((node) => node.textContent === 'Einstellungen')
        ?.closest('[hidden]'),
    ).toBeNull();
    expect(main.querySelector('h1')?.closest('[hidden]')).not.toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(calls);
    expect(
      container.querySelector('.nb-participant-avatar')?.getAttribute('href'),
    ).toBe('#portal-settings');
  });

  it('opens requests as part of Nennung, without a sixth primary navigation item', async () => {
    history.replaceState(null, '', '/fahrer#portal-requests');
    fetchMock.mockResolvedValue(response(view));
    await render();
    expect(
      container.querySelector('.nb-participant-tabs [aria-current]')
        ?.textContent,
    ).toBe('Nennung');
    expect(
      container.querySelectorAll('.nb-participant-tabs > a').length,
    ).toBeLessThanOrEqual(5);
    expect(container.textContent).toContain('Deine Änderungsanträge');
    expect(
      container.querySelector('.nb-participant-back')?.getAttribute('href'),
    ).toBe('#portal-overview');
    expect(container.textContent).not.toContain('NACHRICHTEN');
  });
});

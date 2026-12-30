// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
// The pure entry loads Stripe.js only when a payment is opened; the default entry
// would fetch it from js.stripe.com on every page that imports this module.
import { loadStripe } from '@stripe/stripe-js/pure';
import { CheckoutStartError, EmbeddedCheckout } from './EmbeddedCheckout.js';
import { PaymentReturnStatus } from './PaymentReturnStatus.js';

vi.mock('@stripe/stripe-js/pure', () => ({ loadStripe: vi.fn() }));

let root: Root;
let container: HTMLDivElement;
const flush = () => act(async () => {});
const configResponse = (
  body: unknown = { publishableKey: 'pk_test_fixture' },
) =>
  Promise.resolve(
    new Response(JSON.stringify(body), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    }),
  );

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
});
afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  vi.clearAllMocks();
  vi.unstubAllGlobals();
});

function stripeWith(checkout: {
  mount: ReturnType<typeof vi.fn>;
  destroy: ReturnType<typeof vi.fn>;
}) {
  const express = { mount: vi.fn(), destroy: vi.fn(), on: vi.fn() };
  const initCheckoutElementsSdk = vi.fn(() => ({
    loadActions: async () => ({
      type: 'success',
      actions: {
        confirm: vi.fn(),
        getSession: () => ({
          canConfirm: true,
          email: 'driver@example.com',
          lineItems: [{ name: 'Bergpreis' }],
          total: { total: { amount: '42,00 €' } },
        }),
      },
    }),
    on: vi.fn(),
    createPaymentElement: () => ({
      ...checkout,
      on: (name: string, handler: () => void) => {
        if (name === 'ready') handler();
      },
    }),
    createExpressCheckoutElement: () => express,
  }));
  vi.mocked(loadStripe).mockResolvedValue({ initCheckoutElementsSdk } as never);
  return initCheckoutElementsSdk;
}

describe('embedded checkout', () => {
  it('mounts the provider checkout in the page with the publishable key and the client secret of the session', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() => configResponse()),
    );
    const checkout = { mount: vi.fn(), destroy: vi.fn() };
    const create = stripeWith(checkout);
    await act(async () =>
      root.render(
        <EmbeddedCheckout
          configUrl="/public/organizations/org/payment-config"
          locale="de"
          startCheckout={async () => 'cs_secret'}
        />,
      ),
    );
    await flush();
    expect(vi.mocked(loadStripe)).toHaveBeenCalledWith('pk_test_fixture', {
      locale: 'de',
    });
    expect(create).toHaveBeenCalledWith(
      expect.objectContaining({
        clientSecret: 'cs_secret',
        elementsOptions: expect.any(Object),
      }),
    );
    expect(container.textContent).toContain('Bergpreis');
    expect(container.textContent).toContain('42,00 €');
    expect(container.textContent).toContain('driver@example.com');
    expect(container.querySelector('button')?.textContent).toContain(
      'Jetzt bezahlen',
    );
    expect(checkout.mount).toHaveBeenCalledTimes(1);
    expect(checkout.mount.mock.calls[0]![0]).toBeInstanceOf(HTMLElement);
    await act(async () => root.unmount());
    expect(checkout.destroy).toHaveBeenCalled();
    root = createRoot(container);
  });

  it('passes the connected account along when the server names one', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() =>
        configResponse({
          publishableKey: 'pk_test_fixture',
          accountId: 'acct_1',
        }),
      ),
    );
    stripeWith({ mount: vi.fn(), destroy: vi.fn() });
    await act(async () =>
      root.render(
        <EmbeddedCheckout
          configUrl="/config"
          locale="de"
          startCheckout={async () => 's'}
        />,
      ),
    );
    await flush();
    expect(vi.mocked(loadStripe)).toHaveBeenCalledWith('pk_test_fixture', {
      stripeAccount: 'acct_1',
      locale: 'de',
    });
  });

  it('says so and retries when the checkout cannot be started', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() => configResponse()),
    );
    const checkout = { mount: vi.fn(), destroy: vi.fn() };
    stripeWith(checkout);
    const start = vi
      .fn<() => Promise<string>>()
      .mockRejectedValueOnce(new CheckoutStartError(503))
      .mockResolvedValue('cs_secret');
    await act(async () =>
      root.render(
        <EmbeddedCheckout
          configUrl="/config"
          locale="de"
          startCheckout={start}
        />,
      ),
    );
    await flush();
    expect(container.textContent).toContain('Zahlung nicht gestartet');
    expect(checkout.mount).not.toHaveBeenCalled();
    await act(async () =>
      [...container.querySelectorAll('button')]
        .find((button) => button.textContent === 'Erneut versuchen')!
        .click(),
    );
    await flush();
    expect(start).toHaveBeenCalledTimes(2);
    expect(checkout.mount).toHaveBeenCalledTimes(1);
  });

  it('explains a payment that is already running instead of offering a second one', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() => configResponse()),
    );
    stripeWith({ mount: vi.fn(), destroy: vi.fn() });
    await act(async () =>
      root.render(
        <EmbeddedCheckout
          configUrl="/config"
          locale="de"
          startCheckout={async () => {
            throw new CheckoutStartError(409);
          }}
        />,
      ),
    );
    await flush();
    expect(container.textContent).toContain('läuft bereits eine Zahlung');
    expect(container.textContent).not.toContain('Erneut versuchen');
  });
});

describe('payment return status', () => {
  const answer = (status: string, checkoutOpen = false) =>
    vi.fn(() =>
      Promise.resolve(
        new Response(JSON.stringify({ status, checkoutOpen }), { status: 200 }),
      ),
    );

  it('confirms a payment the ledger holds', async () => {
    vi.stubGlobal('fetch', answer('paid'));
    await act(async () =>
      root.render(<PaymentReturnStatus statusUrl="/status" locale="de" />),
    );
    await flush();
    expect(container.textContent).toContain('Zahlung eingegangen');
  });

  it('does not take the return URL for a payment: unpaid stays open, and a running checkout is waited for', async () => {
    vi.stubGlobal('fetch', answer('open', true));
    await act(async () =>
      root.render(
        <PaymentReturnStatus
          statusUrl="/status"
          locale="de"
          attempts={1}
          intervalMs={1}
        />,
      ),
    );
    await flush();
    expect(container.textContent).not.toContain('Zahlung eingegangen');
    expect(container.textContent).toContain('übermittelt');
  });

  it('asks again while the provider has not reported the payment yet, then shows it', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ status: 'open', checkoutOpen: true })),
      )
      .mockResolvedValue(
        new Response(JSON.stringify({ status: 'paid', checkoutOpen: false })),
      );
    vi.stubGlobal('fetch', fetchMock);
    await act(async () =>
      root.render(
        <PaymentReturnStatus
          statusUrl="/status"
          locale="de"
          attempts={3}
          intervalMs={5}
        />,
      ),
    );
    await act(async () => new Promise((resolve) => setTimeout(resolve, 30)));
    expect(fetchMock.mock.calls.length).toBeGreaterThanOrEqual(2);
    expect(container.textContent).toContain('Zahlung eingegangen');
  });

  it.each(['open', 'cancelled'])(
    'does not claim that no money moved for %s invoices',
    async (status) => {
      vi.stubGlobal('fetch', answer(status));
      await act(async () =>
        root.render(<PaymentReturnStatus statusUrl="/status" locale="de" />),
      );
      await flush();
      expect(container.textContent).not.toContain('nichts abgebucht');
      expect(container.textContent).toContain(
        status === 'cancelled' ? 'storniert' : 'noch keine Zahlung verbucht',
      );
    },
  );

  it('reports an unreadable status instead of claiming success', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.reject(new Error('offline'))),
    );
    await act(async () =>
      root.render(<PaymentReturnStatus statusUrl="/status" locale="de" />),
    );
    await flush();
    expect(container.textContent).toContain('nicht abgerufen werden');
  });
});

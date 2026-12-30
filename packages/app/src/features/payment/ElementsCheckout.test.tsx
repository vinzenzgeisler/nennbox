// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { loadStripe } from '@stripe/stripe-js/pure';
import { EmbeddedCheckout } from './EmbeddedCheckout.js';
import { checkoutAppearance } from './checkoutAppearance.js';
vi.mock('@stripe/stripe-js/pure', () => ({ loadStripe: vi.fn() }));
let root: Root;
let container: HTMLDivElement;
const confirm = vi.fn();
const paymentOptions = vi.fn();
const expressOptions = vi.fn();
const handlers: Record<string, (event: never) => void> = {};
const destroy = vi.fn();
const session = {
  canConfirm: true,
  email: 'driver@example.com',
  lineItems: [{ name: 'Historischer Bergpreis' }],
  total: { total: { amount: '42,00 €' } },
};
beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.stubGlobal(
    'fetch',
    vi.fn(
      async () =>
        new Response(JSON.stringify({ publishableKey: 'pk_test_fixture' })),
    ),
  );
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
  confirm.mockReset();
  paymentOptions.mockClear();
  expressOptions.mockClear();
  destroy.mockClear();
  session.canConfirm = true;
  vi.mocked(loadStripe).mockResolvedValue({
    initCheckoutElementsSdk: () => ({
      loadActions: async () => ({
        type: 'success',
        actions: { confirm, getSession: () => ({ ...session }) },
      }),
      on: (_: string, handler: (event: never) => void) => {
        handlers.change = handler;
      },
      createPaymentElement: (options: unknown) => {
        paymentOptions(options);
        return {
          on: (name: string, handler: () => void) => {
            if (name === 'ready') handler();
          },
          mount: vi.fn(),
          destroy,
        };
      },
      createExpressCheckoutElement: (options: unknown) => {
        expressOptions(options);
        return {
          on: (name: string, handler: (event: never) => void) => {
            handlers[name] = handler;
          },
          mount: vi.fn(),
          destroy,
        };
      },
    }),
  } as never);
});
afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
});
async function render() {
  await act(async () =>
    root.render(
      <EmbeddedCheckout
        configUrl="/config"
        locale="de"
        startCheckout={async () => ({
          clientSecret: 'secret',
          dueAt: '2027-01-15T12:00:00Z',
        })}
        summary={<p>Max Muster · BMW R50 · #42 · Klasse A</p>}
      />,
    ),
  );
}
const pay = () =>
  container.querySelector<HTMLButtonElement>('.nb-reg-btn.is-primary')!;
it('shows authorized summary, server amount and due date with a participant-sized app button', async () => {
  await render();
  expect(container.textContent).toContain('Historischer Bergpreis');
  expect(container.textContent).toContain(
    'Max Muster · BMW R50 · #42 · Klasse A',
  );
  expect(container.textContent).toContain('42,00 €');
  expect(container.textContent).toContain('15.01.2027');
  expect(pay().className).not.toContain('nb-app-btn');
  expect(pay().disabled).toBe(false);
  expect(paymentOptions).toHaveBeenCalledWith(
    expect.objectContaining({
      wallets: { applePay: 'never', googlePay: 'never' },
    }),
  );
  expect(expressOptions).toHaveBeenCalledWith(
    expect.objectContaining({
      paymentMethods: expect.objectContaining({ link: 'never' }),
    }),
  );
});
it('disables confirmation while required payment details are missing and updates after Stripe validation', async () => {
  session.canConfirm = false;
  await render();
  expect(pay().disabled).toBe(true);
  await act(async () =>
    handlers.change!({ ...session, canConfirm: true } as never),
  );
  expect(pay().disabled).toBe(false);
});
it('locks double clicks synchronously and stays processing on success until the canonical redirect', async () => {
  let finish: (value: unknown) => void = () => {};
  confirm.mockImplementation(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  await render();
  await act(async () => {
    pay().click();
    pay().click();
  });
  expect(confirm).toHaveBeenCalledTimes(1);
  expect(pay().disabled).toBe(true);
  expect(pay().textContent).toContain('verarbeitet');
  await act(async () => finish({ type: 'success', session }));
  expect(pay().disabled).toBe(true);
  expect(confirm).toHaveBeenCalledWith(undefined);
});
it('shows provider validation errors and allows correction without starting another session', async () => {
  confirm.mockResolvedValue({
    type: 'error',
    error: { message: 'Bitte Kartennummer prüfen' },
  });
  await render();
  await act(async () => pay().click());
  expect(container.querySelector('[role="alert"]')?.textContent).toContain(
    'Bitte Kartennummer prüfen',
  );
  expect(pay().disabled).toBe(false);
});
it('hides an empty wallet row and confirms an available wallet through the same actions', async () => {
  confirm.mockResolvedValue({ type: 'success', session });
  await render();
  const row = container.querySelectorAll('div[hidden]')[0]!;
  expect(row.hasAttribute('hidden')).toBe(true);
  await act(async () =>
    handlers.ready!({ availablePaymentMethods: { applePay: true } } as never),
  );
  expect(row.hasAttribute('hidden')).toBe(false);
  const event = { paymentFailed: vi.fn() };
  await act(async () => handlers.confirm!(event as never));
  expect(confirm).toHaveBeenCalledWith({ expressCheckoutConfirmEvent: event });
});
it('resolves club accent and local typography for cross-origin fields', () => {
  container.style.setProperty('--ak', '#193b30');
  const options = checkoutAppearance(container);
  expect(options.appearance?.variables).toMatchObject({
    colorPrimary: '#193b30',
    borderRadius: '8px',
    fontSizeBase: '16px',
  });
  expect(options.fonts).toHaveLength(2);
});

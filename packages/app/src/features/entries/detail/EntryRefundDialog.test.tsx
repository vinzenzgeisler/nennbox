// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { EntryRefundDialog } from './EntryRefundDialog.js';

let host: HTMLDivElement;
let root: ReturnType<typeof createRoot>;
beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
});

it('records a bank return with a reason and stable retry key, without claiming to transfer money', async () => {
  const onConfirm = vi.fn();
  await act(async () =>
    root.render(
      <EntryRefundDialog
        invoice={{
          id: 'invoice',
          paymentReference: 'RF18 1234',
          currency: 'EUR',
          totalCents: 4200,
          paidCents: 4200,
          status: 'paid',
          providerPayments: [],
          stuckRefunds: [],
          manualPayments: [{ paymentId: 'receipt', refundableCents: 1250 }],
        }}
        busy={false}
        onConfirm={onConfirm}
        onClose={() => {}}
      />,
    ),
  );
  expect(host.textContent).toContain('Es wird keine Überweisung ausgelöst');
  expect(host.textContent).toContain('Rückzahlung erfassen');
  expect(host.textContent).not.toContain('Stripe-Erstattung');
  const confirm = [...host.querySelectorAll('button')].find(
    (b) => b.textContent === 'Rückzahlung erfassen',
  )!;
  expect(confirm.disabled).toBe(true);
  const reason = host.querySelector('textarea')!;
  await act(async () => {
    Object.getOwnPropertyDescriptor(
      HTMLTextAreaElement.prototype,
      'value',
    )!.set!.call(reason, 'Bereits überwiesen');
    reason.dispatchEvent(new Event('input', { bubbles: true }));
  });
  expect(confirm.disabled).toBe(false);
  await act(async () => confirm.click());
  await act(async () => confirm.click());
  expect(onConfirm).toHaveBeenCalledWith(
    'manual:receipt',
    1250,
    'Bereits überwiesen',
    expect.any(String),
    new Date().toLocaleDateString('sv-SE'),
  );
  expect(onConfirm.mock.calls[0]![3]).toBe(onConfirm.mock.calls[1]![3]);
});

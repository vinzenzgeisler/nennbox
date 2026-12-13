// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { DriverPortalReceipts } from './DriverPortalReceipts.js';
import { DriverPortalWaitlistOffer } from './DriverPortalWaitlistOffer.js';
let node: HTMLDivElement;
let root: Root;
beforeEach(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  node = document.createElement('div');
  document.body.append(node);
  root = createRoot(node);
});
afterEach(async () => {
  await act(async () => root.unmount());
  node.remove();
  vi.unstubAllGlobals();
});
const response = (data: unknown) =>
  Promise.resolve(new Response(JSON.stringify(data)));
async function click() {
  await act(async () => node.querySelector('button')!.click());
}
it('shows a booked payment and refund as authenticated PDF links without exposing invoice IDs', async () => {
  const fetch = vi.fn(() =>
    response({
      receipts: [
        {
          id: 'one',
          amountCents: 5000,
          currency: 'EUR',
          occurredAt: '2026-01-01T00:00:00Z',
        },
        {
          id: 'two',
          amountCents: -1000,
          currency: 'EUR',
          occurredAt: '2026-01-02T00:00:00Z',
        },
      ],
    }),
  );
  vi.stubGlobal('fetch', fetch);
  await act(async () => root.render(<DriverPortalReceipts />));
  expect(fetch).not.toHaveBeenCalled();
  await click();
  expect(node.querySelectorAll('a')).toHaveLength(2);
  expect(node.textContent).toContain('Erstattungsbeleg');
  expect(node.querySelector('a')!.getAttribute('href')).toBe(
    '/public/driver-portal/payment/receipts/one/pdf',
  );
});
it('shows an explicit empty ledger and a retryable receipt error', async () => {
  const fetch = vi
    .fn()
    .mockRejectedValueOnce(new Error('offline'))
    .mockImplementation(() => response({ receipts: [] }));
  vi.stubGlobal('fetch', fetch);
  await act(async () => root.render(<DriverPortalReceipts />));
  await click();
  expect(node.querySelector('[role="alert"]')).not.toBeNull();
  await click();
  expect(node.textContent).toContain('Noch keine Zahlungen');
  expect(node.querySelectorAll('a')).toHaveLength(0);
});
it('shows only this entry offer deadline, expired state, and no fabricated acceptance control', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(() =>
      response({
        offers: [
          { entryId: 'other', deadline: '2099-01-01T00:00:00Z' },
          { entryId: 'mine', deadline: '2000-01-01T00:00:00Z' },
        ],
      }),
    ),
  );
  await act(async () =>
    root.render(<DriverPortalWaitlistOffer entryId="mine" />),
  );
  await click();
  expect(node.querySelector('time')!.dateTime).toBe('2000-01-01T00:00:00Z');
  expect(node.textContent).toContain('abgelaufen');
  expect(node.querySelectorAll('button')).toHaveLength(1);
});

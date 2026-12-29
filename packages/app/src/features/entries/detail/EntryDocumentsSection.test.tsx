// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { EntryResponse as Entry } from '@nennbox/contracts';
import { SessionPermissions } from '../../shell/SessionPermissions.js';
import { EntryDocumentsSection } from './EntryDocumentsSection.js';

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

const entryWith = (invoice: Record<string, unknown>) =>
  ({
    id: 'entry-1',
    statusProjection: { dimensions: [] },
    adminDetails: {
      customAnswers: [],
      invoice: {
        id: '6f1b1c4e-1111-4222-8333-444455556666',
        paymentReference: 'RF18 1234',
        currency: 'EUR',
        totalCents: 4200,
        paidCents: 4200,
        status: 'paid',
        providerPayments: [],
        ...invoice,
      },
    },
  }) as unknown as Entry;

const render = (entry: Entry) =>
  act(async () =>
    root.render(
      <SessionPermissions.Provider value={['payment:write']}>
        <EntryDocumentsSection
          entry={entry}
          busy={false}
          onUpdated={() => {}}
          onRecordPayment={() => {}}
          onRefundPayment={() => {}}
          onReviewDocument={() => {}}
          onRejectDocument={() => {}}
        />
      </SessionPermissions.Provider>,
    ),
  );
const text = () => host.textContent!.replace(/\s/g, ' ');

it('shows an overpayment with the amount and the way to refund it', async () => {
  await render(
    entryWith({
      paidCents: 8400,
      providerPayments: [{ providerPaymentId: 'pi_1', refundableCents: 8400 }],
    }),
  );
  expect(text()).toContain('Überzahlt um 42,00 €');
  expect(text()).toContain('Erstattung / Rückzahlung');
});

it('shows nothing about overpayment when the invoice was paid exactly', async () => {
  await render(entryWith({}));
  expect(text()).not.toContain('Überzahlt');
});

it('shows a failed automatic refund with the pointer to the manual refund', async () => {
  await render(
    entryWith({
      refundIntent: {
        status: 'failed',
        percent: 100,
        refundedCents: 0,
        failure: 'provider_unavailable',
      },
    }),
  );
  expect(text()).toContain('Die automatische Erstattung ist fehlgeschlagen');
});

it('shows a refund that needs review with the way out, and nothing the office cannot use', async () => {
  const stuck = [{ key: 'op-1', providerPaymentId: 'pi_1', amountCents: 2100 }];
  const onAbandonRefund = vi.fn();
  const onReconcileRefund = vi.fn();
  const renderWith = (handler?: typeof onAbandonRefund) =>
    act(async () =>
      root.render(
        <SessionPermissions.Provider value={['payment:write']}>
          <EntryDocumentsSection
            entry={entryWith({ stuckRefunds: stuck })}
            busy={false}
            onUpdated={() => {}}
            onRecordPayment={() => {}}
            onRefundPayment={() => {}}
            onAbandonRefund={handler}
            onReconcileRefund={handler ? onReconcileRefund : undefined}
            onReviewDocument={() => {}}
            onRejectDocument={() => {}}
          />
        </SessionPermissions.Provider>,
      ),
    );
  await renderWith(onAbandonRefund);
  expect(text()).toContain('Eine Erstattung von 21,00 € hängt');
  const button = [...host.querySelectorAll('button')].find(
    (item) => item.textContent === 'Erstattung abbrechen',
  );
  expect(button).toBeDefined();
  act(() => button!.click());
  expect(onAbandonRefund).toHaveBeenCalledWith('op-1', 2100, 'EUR');
  const reconcile = [...host.querySelectorAll('button')].find(
    (item) => item.textContent === 'Klärung anfordern',
  );
  expect(reconcile).toBeDefined();
  act(() => reconcile!.click());
  expect(onReconcileRefund).toHaveBeenCalledWith('op-1', 2100, 'EUR');
  expect(text()).toContain('nicht allein weil im Dashboard');
  await renderWith(undefined);
  expect(
    [...host.querySelectorAll('button')].some(
      (item) => item.textContent === 'Erstattung abbrechen',
    ),
  ).toBe(false);
});

it('explains a payment after the cancellation as fully refundable', async () => {
  await render(
    entryWith({
      providerPayments: [
        { providerPaymentId: 'pi_late', refundableCents: 4200 },
      ],
      refundIntent: {
        status: 'failed',
        percent: null,
        refundedCents: 0,
        failure: 'payment_after_cancellation',
      },
    }),
  );
  expect(text()).toContain('in voller Höhe erstattbar');
  expect(text()).toContain('Erstattungsregel gilt dafür nicht');
});

it('offers only reconciliation for a known provider refund and disables it while busy', async () => {
  const onReconcileRefund = vi.fn();
  const onAbandonRefund = vi.fn();
  const renderKnown = (busy: boolean) =>
    act(async () =>
      root.render(
        <SessionPermissions.Provider value={['payment:write']}>
          <EntryDocumentsSection
            entry={entryWith({
              stuckRefunds: [
                {
                  key: 'known',
                  amountCents: 2100,
                  providerRefundId: 're_known',
                },
              ],
            })}
            busy={busy}
            onUpdated={() => {}}
            onRecordPayment={() => {}}
            onRefundPayment={() => {}}
            onReviewDocument={() => {}}
            onRejectDocument={() => {}}
            onAbandonRefund={onAbandonRefund}
            onReconcileRefund={onReconcileRefund}
          />
        </SessionPermissions.Provider>,
      ),
    );
  await renderKnown(false);
  expect(text()).not.toContain('Erstattung abbrechen');
  const button = host.querySelector('button')!;
  expect(button.textContent).toBe('Klärung anfordern');
  act(() => button.click());
  expect(onReconcileRefund).toHaveBeenCalledWith('known', 2100, 'EUR');
  await renderKnown(true);
  expect(button.disabled).toBe(true);
  act(() => button.click());
  expect(onReconcileRefund).toHaveBeenCalledTimes(1);
  expect(onAbandonRefund).not.toHaveBeenCalled();
});

it('offers recorded bank refunds even when no Stripe payment exists', async () => {
  await render(
    entryWith({
      manualPayments: [{ paymentId: 'receipt', refundableCents: 4200 }],
    }),
  );
  expect(text()).toContain('Erstattung / Rückzahlung');
});

const withWaiver = (value: string, label: string) =>
  ({
    id: 'entry-1',
    eventId: 'event-1',
    statusProjection: {
      dimensions: [
        {
          key: 'waiver',
          value,
          label: { de: label, en: label },
          meaning: value === 'f_pending' ? 'missing' : 'done',
          required: true,
          nextAction: null,
        },
      ],
    },
    documentProjection: {
      lines: [
        {
          kind: 'upload',
          key: 'license',
          label: 'Fahrerlizenz',
          required: true,
          status: 'missing',
        },
      ],
    },
    adminDetails: { customAnswers: [] },
  }) as unknown as Entry;

const renderAs = (entry: Entry, permissions: string[]) =>
  act(async () =>
    root.render(
      <SessionPermissions.Provider value={permissions}>
        <EntryDocumentsSection
          entry={entry}
          busy={false}
          onUpdated={() => {}}
          onRecordPayment={() => {}}
          onRefundPayment={() => {}}
          onReviewDocument={() => {}}
          onRejectDocument={() => {}}
          onRequestDocument={() => {}}
        />
      </SessionPermissions.Provider>,
    ),
  );
const rowText = (label: string) =>
  [...host.querySelectorAll('.nb-document-list li')]
    .find((row) => row.textContent?.includes(label))
    ?.textContent?.replace(/\s/g, ' ');
const buttons = () =>
  [...host.querySelectorAll('button')].map((button) => button.textContent);

it('lists the waiver as an ordinary row with a status pill and a plain label', async () => {
  await renderAs(withWaiver('f_pending', 'F · Ausstehend'), ['entry:inspect']);
  expect(rowText('Haftverzicht Fahrer')).toContain('Ausstehend');
  expect(rowText('Haftverzicht Fahrer')).not.toContain('F ·');
  expect(host.querySelector('.nb-app-pill')).not.toBeNull();
  expect(host.querySelector('.nb-status')).toBeNull();
  expect(buttons()).toContain('Als unterschrieben markieren');
  expect(host.querySelector('input[type="checkbox"]')).toBeNull();
});

it('names a signed waiver and offers to take the receipt back', async () => {
  await renderAs(withWaiver('f_signed', 'F · Unterschrieben'), [
    'entry:inspect',
  ]);
  expect(rowText('Haftverzicht Fahrer')).toContain('Unterschrieben');
  expect(buttons()).toContain('Unterschrift zurücknehmen');
  expect(buttons()).not.toContain('Als unterschrieben markieren');
});

it('does not offer the waiver receipt without inspection permission', async () => {
  await renderAs(withWaiver('f_pending', 'F · Ausstehend'), ['entry:write']);
  expect(buttons()).not.toContain('Als unterschrieben markieren');
});

it('shows document status as pills and the request action as a button', async () => {
  await renderAs(withWaiver('f_pending', 'F · Ausstehend'), ['entry:write']);
  expect(rowText('Fahrerlizenz')).toContain('Fehlt');
  expect(host.querySelector('.nb-document-list .nb-app-pill')).not.toBeNull();
  const request = [...host.querySelectorAll('button')].find(
    (button) => button.textContent === 'Nachfordern',
  );
  expect(request?.className).toContain('nb-app-btn');
});

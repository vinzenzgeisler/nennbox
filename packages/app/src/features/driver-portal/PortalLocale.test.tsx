// @vitest-environment jsdom
import { act, type ReactNode } from 'react';
import { Button } from '@nennbox/ui';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { PortalLocaleProvider, usePortalLocale } from './PortalLocale.js';
import { DriverPortalChanges } from './DriverPortalChanges.js';
import { DriverPortalChangeRequests } from './DriverPortalChangeRequests.js';
import { DriverPortalPayment } from './DriverPortalPayment.js';
import { WithdrawnHealthErasure } from './WithdrawnHealthErasure.js';
import { usePortalChangeActions } from './usePortalChangeActions.js';
import type { Entry, View } from './driverPortalTypes.js';

let container: HTMLDivElement;
let root: Root;
beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
});
afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
});
const show = async (node: ReactNode) => {
  await act(async () => root.render(node));
};
const english = (node: ReactNode) => (
  <PortalLocaleProvider locale="en">{node}</PortalLocaleProvider>
);

it('defaults to German and reacts to a provider locale change', async () => {
  function Copy() {
    const { locale, t } = usePortalLocale();
    return (
      <p>
        {locale}: {t.payment}
      </p>
    );
  }
  await show(<Copy />);
  expect(container.textContent).toBe('de: ZAHLUNG');
  await show(english(<Copy />));
  expect(container.textContent).toBe('en: PAYMENT');
});

it('translates correction fields, permissions and the health erasure dialog', async () => {
  const entry: Entry = {
    id: 'one',
    driverName: 'Ada',
    className: 'Touring',
    status: 'accepted',
    statusCategory: 'accepted',
    statusLabelDe: 'Angenommen',
    waitlistPosition: null,
    notes: [],
    startNumber: null,
    vehicle: 'Car',
    documents: [],
    values: { phone: '123', bloodGroup: 'A+' },
  };
  const view: View = {
    eventName: 'Race',
    startsOn: '2027-01-01',
    endsOn: '2027-01-02',
    entries: [entry],
    messages: [],
    payment: null,
    healthConsent: true,
    changeRights: { phone: 'approval', bloodGroup: 'locked' },
  };
  await show(
    english(
      <DriverPortalChanges
        entry={entry}
        view={view}
        working={false}
        actions={{ save: vi.fn(), withdraw: vi.fn(), deleteHealth: vi.fn() }}
      />,
    ),
  );
  expect(container.textContent).toContain('Correct your details');
  expect(container.textContent).toContain('Approval required');
  expect(container.textContent).toContain('Blood group');
  expect(container.textContent).not.toContain('Gesundheitsdaten');
  await act(async () => {
    Array.from(container.querySelectorAll('button'))
      .find((button) => button.textContent === 'Delete health data')!
      .click();
  });
  expect(document.body.textContent).toContain('Really delete health data?');
  expect(document.body.textContent).toContain('Yes, delete health data');
});

it('translates request history and formats its dates in English', async () => {
  await show(
    english(
      <DriverPortalChangeRequests
        working={false}
        withdraw={vi.fn()}
        requests={[
          {
            id: 'request',
            entryId: 'entry',
            eventId: 'event',
            fieldKey: 'phone',
            oldValue: '123',
            newValue: '456',
            status: 'pending',
            requestedAt: '2026-12-01T10:00:00Z',
            decidedAt: null,
            decidedBy: null,
            decisionReason: null,
          },
        ]}
      />,
    ),
  );
  expect(container.textContent).toContain('Phone · Awaiting approval');
  expect(container.textContent).toContain('Previous: 123 → Requested: 456');
  expect(container.querySelector('time')?.textContent).toBe('01/12/2026');
  expect(container.textContent).toContain('Withdraw request');
});

it('translates payment controls and formats money using the selected locale', async () => {
  await show(
    english(
      <DriverPortalPayment
        waitlisted={false}
        working={false}
        checkoutOpen={false}
        pay={vi.fn()}
        cancelPayment={vi.fn()}
        payment={{
          status: 'partially_paid',
          totalCents: 4200,
          paidCents: 1200,
          currency: 'EUR',
          onlinePayable: true,
          checkoutPending: true,
          paymentReference: 'RACE',
          accountName: 'Club',
          iban: 'DE123',
          bic: 'BANK',
        }}
      />,
    ),
  );
  expect(container.textContent).toContain('Partially paid');
  expect(container.textContent).toContain('€42.00');
  expect(container.textContent).toContain('Outstanding: €30.00');
  expect(container.textContent).toContain('Resume payment');
  expect(container.textContent).toContain('Cancel payment');
  expect(container.textContent).toContain('Payment reference');
  const writeText = vi.fn().mockResolvedValue(undefined);
  vi.stubGlobal('navigator', { clipboard: { writeText } });
  const copyIban = container.querySelector<HTMLButtonElement>(
    'button[aria-label="Copy IBAN"]',
  )!;
  await act(async () => copyIban.click());
  expect(writeText).toHaveBeenCalledWith('DE123');
  expect(copyIban.textContent).toBe('Copied');
});

it('translates closed-portal erasure copy and its success notice', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn().mockResolvedValue(new Response('{"deleted":true}')),
  );
  await show(english(<WithdrawnHealthErasure entryId="entry" />));
  expect(container.textContent).toContain('Entry withdrawn');
  expect(container.textContent).toContain('Access to your entry is closed.');
  await act(async () => container.querySelector('button')!.click());
  expect(container.textContent).toContain('Your health data has been deleted.');
});

it('uses English notices for change action success and failure', async () => {
  const setNotice = vi.fn();
  const fetchMock = vi.fn().mockResolvedValue(new Response('{}'));
  vi.stubGlobal('fetch', fetchMock);
  function Actions() {
    const actions = usePortalChangeActions({
      refresh: async () => {},
      setWorking: vi.fn(),
      setNotice,
      onStepUpRequired: vi.fn(),
    });
    return (
      <Button onClick={() => void actions.save('entry', { phone: '123' })}>
        Save
      </Button>
    );
  }
  await show(english(<Actions />));
  await act(async () => container.querySelector('button')!.click());
  expect(setNotice).toHaveBeenLastCalledWith('Your details have been saved.');
  fetchMock.mockRejectedValueOnce(new Error('offline'));
  await act(async () => container.querySelector('button')!.click());
  expect(setNotice).toHaveBeenLastCalledWith(
    'Your details could not be saved. Please check your input and editing permissions.',
    'error',
  );
});

// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DriverPortal } from './DriverPortal.js';
import type { View } from './driverPortalTypes.js';

const entry: View['entries'][number] = {
  id: 'one',
  driverName: 'Test Fahrer',
  className: 'Touring',
  status: 'accepted',
  statusCategory: 'accepted',
  statusLabelDe: null,
  waitlistPosition: null,
  notes: [],
  startNumber: null,
  vehicle: 'Auto',
  documents: [],
};
const noClaim = {
  status: 'paid',
  totalCents: 0,
  paidCents: 0,
  onlinePayable: false,
  checkoutPending: false,
  currency: 'EUR',
  paymentReference: 'RF18 0000 0000',
  accountName: 'MSC Hohenstein',
  iban: 'DE02120300000000202051',
  bic: 'BYLADEM1001',
};
const base: View = {
  eventName: 'Testfahrt',
  startsOn: '2027-05-01',
  endsOn: '2027-05-02',
  entries: [entry],
  messages: [],
  payment: null,
  editableFields: [],
  contact: null,
};
let root: Root;
let container: HTMLDivElement;
const fetchMock = vi.fn<typeof fetch>();
const response = (body: unknown) =>
  new Response(JSON.stringify(body), {
    status: 200,
    headers: { 'content-type': 'application/json' },
  });
async function show(view: View) {
  fetchMock.mockImplementation(async (url) =>
    String(url).endsWith('/redeem') ? response({}) : response(view),
  );
  await act(async () => root.render(<DriverPortal eventSlug="test" />));
}
const text = () => container.textContent!.replace(/\u00a0/g, ' ');

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.stubGlobal('fetch', fetchMock);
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

describe('portal payment panel without a claim', () => {
  it('says nothing is due while on the waitlist, without "Bezahlt" or a payment reference', async () => {
    await show({
      ...base,
      entries: [
        {
          ...entry,
          status: 'waitlisted',
          statusCategory: 'waitlisted',
          waitlistPosition: 2,
        },
      ],
      payment: noClaim,
    });
    expect(text()).toContain(
      'Keine Zahlung fällig, solange du auf der Warteliste stehst',
    );
    expect(text()).not.toContain('Bezahlt');
    expect(text()).not.toContain('Verwendungszweck');
    expect(text()).not.toContain('RF18 0000 0000');
    expect(text()).not.toContain('IBAN');
  });
  it('never claims "Bezahlt" for 0 € without a claim, also when not waitlisted', async () => {
    await show({ ...base, payment: noClaim });
    expect(text()).toContain('Keine Zahlung fällig');
    expect(text()).not.toContain('Bezahlt');
    expect(text()).not.toContain('Verwendungszweck');
  });
  it('still shows "Bezahlt" for a real, settled claim', async () => {
    await show({
      ...base,
      payment: { ...noClaim, totalCents: 4200, paidCents: 4200 },
    });
    expect(text()).toContain('Bezahlt');
    expect(text()).toContain('Verwendungszweck');
  });
  it('keeps the normal payment panel for a waitlist entry that owes a fee', async () => {
    await show({
      ...base,
      entries: [
        { ...entry, status: 'waitlisted', statusCategory: 'waitlisted' },
      ],
      payment: { ...noClaim, status: 'open', totalCents: 1500 },
    });
    expect(text()).toContain('Noch offen');
    expect(text()).toContain('Verwendungszweck');
    expect(text()).not.toContain('Keine Zahlung fällig');
  });
});

describe('portal wording and layout', () => {
  it('names the accepted status like the administration when no label is configured', async () => {
    await show(base);
    expect(text()).toContain('Zugelassen');
    expect(text()).not.toContain('Angenommen');
  });
  it('keeps a label configured in the workflow', async () => {
    await show({
      ...base,
      entries: [{ ...entry, statusLabelDe: 'Startberechtigt' }],
    });
    expect(text()).toContain('Startberechtigt');
    expect(text()).not.toContain('Zugelassen');
  });
  it('lets a long event title wrap and hyphenate in German on narrow screens', async () => {
    await show({ ...base, eventName: 'Donaudampfschifffahrtsgesellschaft' });
    expect(
      container.querySelector('.driver-portal')!.getAttribute('lang'),
    ).toBe('de');
    const css = readFileSync(
      join(
        process.cwd(),
        'packages/app/src/features/driver-portal/driver-portal.css',
      ),
      'utf8',
    );
    const rule = /\.driver-portal-intro h1 \{([^}]*)\}/.exec(css)![1]!;
    expect(rule).toContain('overflow-wrap: anywhere');
    expect(rule).toContain('hyphens: auto');
  });
});

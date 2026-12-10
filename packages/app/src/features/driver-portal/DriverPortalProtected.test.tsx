// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DriverPortal } from './DriverPortal.js';
import type { View } from './driverPortalTypes.js';

const entry = {
  id: 'one',
  driverName: 'Test Fahrer',
  className: 'Touring',
  status: 'accepted',
  statusCategory: 'accepted',
  statusLabelDe: 'Angenommen',
  waitlistPosition: null,
  notes: [],
  startNumber: 7,
  vehicle: 'Auto',
  documents: [],
  values: { firstName: 'Test', displacement: 1990 },
};
const locked: View = {
  eventName: 'Testfahrt',
  startsOn: '2027-05-01',
  endsOn: '2027-05-02',
  entries: [entry],
  messages: [],
  payment: null,
  healthConsent: true,
  healthLocked: true,
  stepUpLocked: true,
  lockedFields: ['dateOfBirth', 'phone', 'street', 'licenseNumber'],
  changeRights: { firstName: 'locked', displacement: 'approval' },
  changes: [],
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
  vi.stubGlobal('fetch', fetchMock);
  fetchMock.mockReset();
  history.replaceState(null, '', '/fahrer');
  fetchMock.mockImplementation(async (_url, options) =>
    options?.method === 'POST' ? response({}) : response(locked),
  );
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
});
afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
});
const render = () =>
  act(async () => root.render(<DriverPortal eventSlug="test" />));
const buttons = (label: string) =>
  [...document.querySelectorAll('button')].filter(
    (item) => item.textContent === label,
  );
const stepUpRequests = () =>
  fetchMock.mock.calls.filter(([url]) =>
    String(url).endsWith('/step-up/request'),
  );

const list = () =>
  container.querySelector<HTMLElement>('.driver-portal-protected');

describe('protected participant details (#291)', () => {
  it('lists masked fields by name only and keeps name, class, status and start number visible', async () => {
    await render();
    for (const label of ['Geburtsdatum', 'Telefon', 'Straße', 'Lizenznummer'])
      expect(list()?.textContent).toContain(label);
    expect(list()?.textContent).toContain('••••••');
    expect(container.querySelector('input[aria-label="Telefon"]')).toBeNull();
    expect(container.textContent).toContain('Test Fahrer');
    expect(container.textContent).toContain('Touring');
    expect(container.textContent).toContain('Angenommen');
    expect(container.textContent).toContain('Startnummer: 7');
    expect(stepUpRequests()).toHaveLength(0);
  });

  it('mails a code only after "Anzeigen" is pressed', async () => {
    await render();
    const show = [...(list()?.parentElement?.querySelectorAll('button') ?? [])];
    expect(show.map((item) => item.textContent)).toEqual(['Anzeigen']);
    await act(async () => show[0]!.click());
    expect(stepUpRequests()).toHaveLength(1);
  });

  it('shows no protected list once the step-up is valid', async () => {
    fetchMock.mockImplementation(async () =>
      response({
        ...locked,
        healthLocked: false,
        stepUpLocked: false,
        lockedFields: [],
        changeRights: { ...locked.changeRights, phone: 'free' },
        entries: [{ ...entry, values: { ...entry.values, phone: '0151 123' } }],
      }),
    );
    await render();
    expect(list()).toBeNull();
    expect(
      container.querySelector<HTMLInputElement>('input[aria-label="Telefon"]')
        ?.value,
    ).toBe('0151 123');
  });

  it('asks for the step-up when the server refuses a protected change with 403', async () => {
    fetchMock.mockImplementation(async (url, options) => {
      if (options?.method === 'PATCH') return response({}, 403);
      if (options?.method === 'POST') return response({});
      void url;
      return response({
        ...locked,
        stepUpLocked: false,
        lockedFields: [],
        changeRights: { ...locked.changeRights, phone: 'free' },
        entries: [{ ...entry, values: { ...entry.values, phone: '1' } }],
      });
    });
    await render();
    const phone = container.querySelector<HTMLInputElement>(
      'input[aria-label="Telefon"]',
    )!;
    await act(async () => {
      Object.getOwnPropertyDescriptor(
        HTMLInputElement.prototype,
        'value',
      )!.set!.call(phone, '2');
      phone.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await act(async () =>
      container
        .querySelector('form')!
        .dispatchEvent(
          new Event('submit', { bubbles: true, cancelable: true }),
        ),
    );
    expect(container.textContent).toContain('frischen Code');
    expect(stepUpRequests()).toHaveLength(1);
  });
});

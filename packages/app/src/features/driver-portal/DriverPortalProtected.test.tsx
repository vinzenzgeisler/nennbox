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
  startNumber: '7',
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
  stepUpChallenge: { kind: 'postalCode', attemptsLeft: 5 },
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

  // jsdom has no modal dialogs: the step-up dialog is found by its heading.
  const stepUpDialog = () =>
    [...document.body.querySelectorAll('dialog')].find((item) =>
      /Zur Sicherheit|For your security|Geschützte Angaben anzeigen|Show protected details/.test(
        item.querySelector('h2')?.textContent ?? '',
      ),
    );
  const press = async (label: string) => {
    const scope = stepUpDialog() ?? document.body;
    const button = [...scope.querySelectorAll('button')].find(
      (item) => item.textContent === label,
    );
    expect(button, label).toBeDefined();
    await act(async () => button!.click());
  };
  const openStepUp = async (label = 'Anzeigen') => {
    const button = [
      ...(list()?.parentElement?.querySelectorAll('button') ?? []),
    ].find((item) => item.textContent === label);
    await act(async () => button!.click());
  };
  const type = async (label: string, value: string) => {
    const input = stepUpDialog()!.querySelector<HTMLInputElement>(
      `input[aria-label="${label}"]`,
    )!;
    await act(async () => {
      Object.getOwnPropertyDescriptor(
        HTMLInputElement.prototype,
        'value',
      )!.set!.call(input, value);
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
  };
  const challengeCalls = () =>
    fetchMock.mock.calls.filter(([url]) =>
      String(url).endsWith('/step-up/challenge'),
    );
  const dialogText = () => stepUpDialog()?.textContent ?? '';

  it('asks the security question after "Anzeigen" and sends no mail', async () => {
    await render();
    const show = [...(list()?.parentElement?.querySelectorAll('button') ?? [])];
    expect(show.map((item) => item.textContent)).toEqual(['Anzeigen']);
    await act(async () => show[0]!.click());
    expect(dialogText()).toContain(
      'Zur Sicherheit: Wie lautet die Postleitzahl deiner Anschrift?',
    );
    expect(dialogText()).toContain('Stattdessen Code per Mail');
    expect(stepUpRequests()).toHaveLength(0);
  });

  it('shows the attempts left after a wrong answer and unlocks on the right one', async () => {
    await render();
    await openStepUp();
    fetchMock.mockImplementation(async (url, options) =>
      String(url).endsWith('/step-up/challenge')
        ? JSON.parse(String(options?.body)).answer === '70173'
          ? response({ confirmed: true, attemptsLeft: 5 })
          : response({ confirmed: false, attemptsLeft: 4 })
        : response(locked),
    );
    await type('Postleitzahl', '99999');
    await press('Anzeigen');
    expect(dialogText()).toContain('Du hast noch 4 Versuche.');
    expect(dialogText()).not.toContain('kurzen Sicherheitsabfrage');
    expect(
      stepUpDialog()!.querySelectorAll('.nb-field .nb-error[role="alert"]'),
    ).toHaveLength(1);
    expect(stepUpDialog()!.querySelectorAll('.nb-banner')).toHaveLength(0);
    const answerField = stepUpDialog()!.querySelector(
      'input[aria-label="Postleitzahl"]',
    )!;
    expect(answerField.getAttribute('aria-invalid')).toBe('true');
    expect(
      document.getElementById(answerField.getAttribute('aria-describedby')!)
        ?.textContent,
    ).toContain('Du hast noch 4 Versuche.');
    // The wrong answer is gone from the field and no hint names what was off.
    expect(
      stepUpDialog()!.querySelector<HTMLInputElement>(
        'input[aria-label="Postleitzahl"]',
      )?.value,
    ).toBe('');
    await type('Postleitzahl', '70173');
    await press('Anzeigen');
    expect(
      challengeCalls().map(([, o]) => JSON.parse(String(o?.body))),
    ).toEqual([{ answer: '99999' }, { answer: '70173' }]);
    // A right answer reloads the view (which then comes unlocked) and mails nothing.
    expect(
      fetchMock.mock.calls.filter(
        ([url, o]) =>
          String(url) === '/public/driver-portal' &&
          (o?.method ?? 'GET') === 'GET',
      ).length,
    ).toBeGreaterThan(1);
    expect(stepUpRequests()).toHaveLength(0);
  });

  it('falls back to the mailed code when the attempts are used up', async () => {
    await render();
    await openStepUp();
    fetchMock.mockImplementation(async (url) =>
      String(url).endsWith('/step-up/challenge')
        ? response({ confirmed: false, attemptsLeft: 0 })
        : response(locked),
    );
    await type('Postleitzahl', '1');
    await press('Anzeigen');
    expect(dialogText()).toContain('Zu viele falsche Eingaben');
    expect(dialogText()).toContain('6-stelliger Code');
    expect(stepUpRequests()).toHaveLength(1);
  });

  it('offers "Stattdessen Code per Mail" and mails only on that click', async () => {
    await render();
    await openStepUp();
    expect(stepUpRequests()).toHaveLength(0);
    await press('Stattdessen Code per Mail');
    expect(stepUpRequests()).toHaveLength(1);
    expect(dialogText()).toContain('6-stelliger Code');
  });

  it('asks for the birth date when no address is on record', async () => {
    fetchMock.mockImplementation(async (_url, options) =>
      options?.method === 'POST'
        ? response({})
        : response({
            ...locked,
            stepUpChallenge: { kind: 'dateOfBirth', attemptsLeft: 5 },
          }),
    );
    await render();
    await openStepUp();
    expect(dialogText()).toContain(
      'Zur Sicherheit: Wie lautet dein Geburtsdatum?',
    );
    expect(
      stepUpDialog()!.querySelector(
        'input[type="date"][aria-label="Geburtsdatum"]',
      ),
    ).not.toBeNull();
  });

  it('goes straight to the mailed code when nothing can be asked', async () => {
    fetchMock.mockImplementation(async (_url, options) =>
      options?.method === 'POST'
        ? response({})
        : response({
            ...locked,
            stepUpChallenge: { kind: 'code', attemptsLeft: 0 },
          }),
    );
    await render();
    await openStepUp();
    expect(dialogText()).toContain('6-stelliger Code');
    expect(stepUpRequests()).toHaveLength(1);
  });

  it('asks in English with the English portal language', async () => {
    history.replaceState(null, '', '/fahrer?lang=en');
    await render();
    await openStepUp('Show');
    expect(dialogText()).toContain(
      'For your security: what is the postal code of your address?',
    );
    expect(dialogText()).toContain('Send a code by e-mail instead');
    expect(stepUpRequests()).toHaveLength(0);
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
    expect(container.textContent).toContain('Sicherheitsabfrage');
    expect(dialogText()).toContain('Zur Sicherheit');
    expect(stepUpRequests()).toHaveLength(0);
  });
});

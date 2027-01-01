// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  defaultRegistrationFormConfig,
  mergeRegistrationFormConfig,
  type RegistrationFormConfigPatch,
} from '@nennbox/contracts';
import { adminFetch } from '../../auth.js';
import { EventPaymentSettings } from './EventPaymentSettings.js';

vi.mock('../../auth.js', () => ({ adminFetch: vi.fn() }));

let root: Root;
let provider: { configured: boolean; mode: 'test' | 'live' | null };
let container: HTMLDivElement;
const json = (data: unknown, status = 200) =>
  Promise.resolve(
    new Response(JSON.stringify(data), {
      status,
      headers: { 'content-type': 'application/json' },
    }),
  );
const eventConfig = (config: RegistrationFormConfigPatch = {}) =>
  json({
    config,
    inheritedConfig: defaultRegistrationFormConfig,
    effectiveConfig: mergeRegistrationFormConfig(
      defaultRegistrationFormConfig,
      config,
    ),
  });
const puts = () =>
  vi.mocked(adminFetch).mock.calls.filter(([, init]) => init?.method === 'PUT');
const button = (label: string) =>
  [...container.querySelectorAll('button')].find(
    (node) => node.textContent === label,
  )!;
const onlineLabel = 'Online bezahlen anbieten (Stripe)';
const option = (label: string) =>
  [...container.querySelectorAll('label')]
    .find((node) => node.textContent?.startsWith(label))!
    .querySelector('input')!;
const checkbox = (label: string) =>
  [...container.querySelectorAll('label')]
    .find((node) => node.textContent === label)!
    .querySelector('input')!;

beforeEach(async () => {
  provider = { configured: true, mode: 'live' };
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.mocked(adminFetch).mockImplementation(async (input, init) => {
    const url = String(input);
    if (init?.method === 'PUT') return json({});
    if (url === '/admin/payments/provider') return json(provider);
    return url.includes('/events/')
      ? eventConfig()
      : json({ config: defaultRegistrationFormConfig });
  });
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
  await act(async () =>
    root.render(<EventPaymentSettings eventId="event-1" />),
  );
});
afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  vi.clearAllMocks();
  vi.unstubAllGlobals();
});

describe('payment settings in the event setup', () => {
  it('offers payment methods and the refund rule of this event', () => {
    expect(container.textContent).toContain(
      'Zahlungsarten für diese Veranstaltung',
    );
    expect(container.textContent).toContain('Überweisung anbieten');
    expect(container.textContent).toContain(
      'Online-Zahlungen bei Absage automatisch erstatten',
    );
  });

  it('separates payment paths with their configured status before the refund editor', () => {
    const titles = [...container.querySelectorAll('section h2')].map(
      (node) => node.textContent,
    );
    expect(titles).toEqual([
      'Zahlungsarten für diese Veranstaltung',
      'Überweisung',
      'Onlinezahlung',
      'Kasse vor Ort',
      'Erstattung',
    ]);
    const section = (title: string) =>
      [...container.querySelectorAll('section')].find(
        (node) => node.querySelector('h2')?.textContent === title,
      )!;
    expect(section('Überweisung').textContent).toContain('Aktiv');
    expect(section('Überweisung').textContent).toContain(
      'hinterlegter Bankverbindung',
    );
    expect(section('Onlinezahlung').textContent).toContain('Aus');
    expect(section('Kasse vor Ort').textContent).toContain('Aus');
    expect(container.textContent).toContain(
      'werden von der Organisation übernommen',
    );
  });

  it('saves the existing shared onsite setting without inventing cash or terminal flags', async () => {
    await act(async () => checkbox('Kasse vor Ort anbieten').click());
    expect(container.textContent).toContain(
      'bis zur Buchung der Zahlung offen',
    );
    await act(async () => button('Zahlungseinstellungen speichern').click());
    expect(JSON.parse(String(puts()[0]![1]?.body))).toEqual({
      payments: { ...defaultRegistrationFormConfig.payments, onSite: true },
    });
  });

  it('saves bank transfer without changing the other payment paths or latest form fields', async () => {
    await act(async () => checkbox('Überweisung anbieten').click());
    vi.mocked(adminFetch).mockImplementation(async (_input, init) =>
      init?.method === 'PUT'
        ? json({})
        : eventConfig({ fields: { phone: { state: 'required' } } }),
    );
    await act(async () => button('Zahlungseinstellungen speichern').click());
    expect(JSON.parse(String(puts()[0]![1]?.body))).toEqual({
      fields: { phone: { state: 'required' } },
      payments: {
        ...defaultRegistrationFormConfig.payments,
        bankTransfer: false,
      },
    });
  });

  it('saves only the event override for the payments the organizer changed', async () => {
    await act(async () => checkbox(onlineLabel).click());
    await act(async () =>
      option('Nur bestimmte Zahlungsarten anbieten').click(),
    );
    await act(async () => button('Zahlungseinstellungen speichern').click());
    expect(puts()).toHaveLength(1);
    const [url, init] = puts()[0]!;
    expect(url).toBe('/admin/events/event-1/registration-form-config');
    expect(JSON.parse(String(init?.body))).toEqual({
      payments: {
        onlineEnabled: true,
        onlineMethods: ['card'],
        bankTransfer: true,
      },
    });
    expect(container.textContent).toContain(
      'Zahlungseinstellungen gespeichert.',
    );
  });

  it('leaves the choice of methods to Stripe unless the organizer restricts them', async () => {
    await act(async () => checkbox(onlineLabel).click());
    expect(container.textContent).toContain('Stripe entscheidet (empfohlen)');
    expect(container.textContent).toContain('Stripe-Dashboard');
    await act(async () => button('Zahlungseinstellungen speichern').click());
    expect(JSON.parse(String(puts()[0]![1]?.body))).toEqual({
      payments: {
        onlineEnabled: true,
        onlineMethods: [],
        bankTransfer: true,
      },
    });
  });

  it('lets the organizer set how long an opened online payment stays payable', async () => {
    await act(async () => checkbox(onlineLabel).click());
    const field = container.querySelector<HTMLInputElement>(
      'input[inputmode="numeric"]',
    )!;
    const type = async (value: string) =>
      act(async () => {
        Object.getOwnPropertyDescriptor(
          HTMLInputElement.prototype,
          'value',
        )!.set!.call(field, value);
        field.dispatchEvent(new Event('input', { bubbles: true }));
      });
    await type('10');
    expect(container.textContent).toContain('von 30 bis 1440');
    await type('90');
    await act(async () => button('Zahlungseinstellungen speichern').click());
    expect(
      JSON.parse(String(puts()[0]![1]?.body)).payments.checkoutLifetimeMinutes,
    ).toBe(90);
  });

  it('does not offer SEPA direct debit any more', async () => {
    await act(async () => checkbox(onlineLabel).click());
    await act(async () =>
      option('Nur bestimmte Zahlungsarten anbieten').click(),
    );
    expect(container.textContent).not.toMatch(/SEPA|Lastschrift/);
    expect(
      [
        ...container.querySelectorAll(
          '[aria-label="Erlaubte Zahlungsarten"] label',
        ),
      ].map((node) => node.textContent),
    ).toEqual(['Karte (inkl. Apple Pay und Google Pay)', 'PayPal', 'Klarna']);
  });

  it('warns the organizer when online payment is on but the server has no Stripe keys', async () => {
    provider = { configured: false, mode: null };
    await act(async () => root.unmount());
    root = createRoot(container);
    await act(async () =>
      root.render(<EventPaymentSettings eventId="event-1" />),
    );
    await act(async () => checkbox(onlineLabel).click());
    expect(container.textContent).toContain(
      'Stripe ist auf diesem Server nicht eingerichtet',
    );
    expect(container.textContent).toContain('STRIPE_PUBLISHABLE_KEY');
  });

  it('says so when the server runs Stripe in test mode', async () => {
    provider = { configured: true, mode: 'test' };
    await act(async () => root.unmount());
    root = createRoot(container);
    await act(async () =>
      root.render(<EventPaymentSettings eventId="event-1" />),
    );
    await act(async () => checkbox(onlineLabel).click());
    expect(container.textContent).toContain('Stripe läuft im Testmodus');
  });

  it('shows no server warning while online payment is switched off', () => {
    expect(container.textContent).not.toContain('nicht eingerichtet');
  });

  it('refuses to save an incomplete refund rule and says what is missing', async () => {
    await act(async () =>
      checkbox('Online-Zahlungen bei Absage automatisch erstatten').click(),
    );
    await act(async () => button('Stufe hinzufügen').click());
    const percent = container.querySelectorAll<HTMLInputElement>(
      'input:not([type="checkbox"])',
    )[1]!;
    await act(async () => {
      Object.getOwnPropertyDescriptor(
        HTMLInputElement.prototype,
        'value',
      )!.set!.call(percent, '');
      percent.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await act(async () => button('Zahlungseinstellungen speichern').click());
    expect(puts()).toHaveLength(0);
    expect(container.textContent).toContain(
      'Bitte fülle bei jeder Erstattungsstufe',
    );
    expect(container.textContent).toContain('Bitte eine ganze Zahl angeben.');
  });

  it('tells the organizer when saving failed', async () => {
    vi.mocked(adminFetch).mockImplementation(async (input, init) =>
      init?.method === 'PUT'
        ? json({}, 500)
        : String(input).includes('/events/')
          ? eventConfig()
          : json({ config: defaultRegistrationFormConfig }),
    );
    await act(async () => button('Zahlungseinstellungen speichern').click());
    expect(container.textContent).toContain(
      'Zahlungseinstellungen konnten nicht gespeichert werden.',
    );
  });
});

it('can inherit organization payments again without leaving stale refund drafts', async () => {
  await act(async () =>
    checkbox('Online-Zahlungen bei Absage automatisch erstatten').click(),
  );
  await act(async () => button('Stufe hinzufügen').click());
  await act(async () =>
    button(
      'Zahlungsarten und Erstattungsregel von Organisation übernehmen',
    ).click(),
  );
  expect(container.textContent).not.toContain('Stufe entfernen');
  await act(async () => button('Zahlungseinstellungen speichern').click());
  expect(JSON.parse(String(puts()[0]![1]?.body))).toEqual({});
  await act(async () =>
    checkbox('Online-Zahlungen bei Absage automatisch erstatten').click(),
  );
  expect(container.textContent).not.toContain('Stufe entfernen');
});

it('does not overwrite field settings when the latest config cannot be loaded', async () => {
  vi.mocked(adminFetch).mockResolvedValue(new Response('{}', { status: 500 }));
  await act(async () => button('Zahlungseinstellungen speichern').click());
  expect(puts()).toHaveLength(0);
  expect(container.textContent).toContain(
    'Zahlungseinstellungen konnten nicht gespeichert werden.',
  );
});

it('previews open cash sessions and confirms removal explicitly', async () => {
  vi.mocked(adminFetch).mockImplementation(async (input, init) => {
    if (init?.method !== 'PUT') return eventConfig();
    return String(input).includes('confirm=payment-change')
      ? json({})
      : json(
          {
            error: 'payment-change-confirmation-required',
            preview: {
              impact: {
                openInvoices: 0,
                participants: 0,
                pendingCheckouts: 0,
                openCashSessions: 2,
              },
            },
          },
          409,
        );
  });
  await act(async () => button('Zahlungseinstellungen speichern').click());
  expect(document.body.textContent).toContain('2 offene Kassensitzung(en)');
  expect(document.body.textContent).toContain('weiterhin abschließen');
  const confirm = [...document.body.querySelectorAll('button')].find(
    (node) => node.textContent === 'Änderung bestätigen',
  )!;
  await act(async () => confirm.click());
  expect(puts().at(-1)![0]).toContain('?confirm=payment-change');
  expect(container.textContent).toContain('Zahlungseinstellungen gespeichert.');
});

it('names statement lines that are still to be assigned when bank transfer is removed', async () => {
  vi.mocked(adminFetch).mockImplementation(async (_input, init) =>
    init?.method !== 'PUT'
      ? eventConfig()
      : json(
          {
            error: 'payment-change-confirmation-required',
            preview: {
              impact: {
                openInvoices: 0,
                participants: 0,
                pendingCheckouts: 0,
                openBankLines: 3,
              },
            },
          },
          409,
        ),
  );
  await act(async () => button('Zahlungseinstellungen speichern').click());
  expect(document.body.textContent).toContain(
    '3 nicht gebuchte Kontoauszugsposten',
  );
  expect(document.body.textContent).toContain('weiterhin zuordnen');
});

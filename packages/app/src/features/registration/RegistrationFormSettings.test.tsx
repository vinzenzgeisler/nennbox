// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { SessionAccess } from '../shell/SessionPermissions.js';
import { defaultRegistrationFormConfig } from '@nennbox/contracts';
import { RegistrationFormSettings } from './RegistrationFormSettings.js';
import { invalidateRegistrationConfig } from './useRegistrationConfig.js';

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  // Every test mounts with its own server answers, never with the previous test's.
  invalidateRegistrationConfig();
  vi.spyOn(window.navigator, 'language', 'get').mockReturnValue('de-DE');
});
let container: HTMLDivElement;
let root: ReturnType<typeof createRoot>;
afterEach(() => {
  act(() => root?.unmount());
  container?.remove();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});
async function mount(
  embedded = false,
  saveFails = false,
  eventConfig: object = {},
  participant = false,
  publicEvent?: { slug: string; status: string },
  eventScoped = false,
) {
  const fetch = vi.fn(async (_url: string, init?: RequestInit) => ({
    ok: !(saveFails && init?.method === 'PUT'),
    status: 200,
    json: async () =>
      _url === '/admin/payments/provider'
        ? { configured: true, mode: 'live' }
        : init?.method === 'POST'
          ? { objectId: 'uploaded-logo' }
          : {
              inheritedConfig: {
                ...defaultRegistrationFormConfig,
                payments: {
                  onlineEnabled: true,
                  onlineMethods: ['paypal'],
                  bankTransfer: true,
                },
                customFields: [
                  {
                    key: 'existing',
                    type: 'text',
                    label: { de: 'Eigenes Testfeld', en: 'Test field' },
                    required: false,
                  },
                ],
              },
              effectiveConfig: defaultRegistrationFormConfig,
              config: _url.includes('/events/')
                ? eventConfig
                : {
                    ...defaultRegistrationFormConfig,
                    payments: {
                      onlineEnabled: true,
                      onlineMethods: ['paypal'],
                      bankTransfer: true,
                    },
                    customFields: [
                      {
                        key: 'existing',
                        type: 'text',
                        label: { de: 'Eigenes Testfeld', en: 'Test field' },
                        required: false,
                      },
                    ],
                  },
            },
  }));
  vi.stubGlobal('fetch', fetch);
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
  await act(async () =>
    root.render(
      <SessionAccess
        permissions={['role:admin', 'event:write']}
        eventScoped={eventScoped}
      >
        <RegistrationFormSettings
          eventId="event-one"
          embedded={embedded}
          participant={participant}
          publicEvent={publicEvent}
        />
      </SessionAccess>,
    ),
  );
  return fetch;
}
function mountWith(publicEvent: { slug: string; status: string }) {
  return mount(true, false, {}, false, publicEvent);
}
function button(text: string) {
  return [...container.querySelectorAll('button')].find(
    (button) => button.textContent?.trim() === text,
  )!;
}
function control(text: string) {
  return [...container.querySelectorAll('label')]
    .find(
      (label) =>
        label.firstElementChild?.textContent === text ||
        label.textContent === text,
    )
    ?.querySelector('input,select,textarea') as
    HTMLInputElement | HTMLSelectElement;
}
async function select(element: HTMLSelectElement, value: string) {
  await act(async () => {
    Object.getOwnPropertyDescriptor(
      HTMLSelectElement.prototype,
      'value',
    )!.set!.call(element, value);
    element.dispatchEvent(new Event('change', { bubbles: true }));
  });
}
it('prioritizes participant change rights without removing form configuration', async () => {
  await mount(false, false, {}, true);
  expect(container.querySelector('h2')?.textContent).toBe('Teilnehmerbereich');
  const rights = [...container.querySelectorAll('summary')].find(
    (item) => item.textContent === 'Änderungsrechte nach Nennung',
  )!;
  const editor = container.querySelector('.nb-app-settings-editor')!;
  expect(
    rights.compareDocumentPosition(editor) & Node.DOCUMENT_POSITION_FOLLOWING,
  ).toBeTruthy();
  expect(control('Telefon · Änderung nach Nennung')).toBeDefined();
  expect(
    container.querySelector('[role="radiogroup"][aria-label="Telefon"]'),
  ).not.toBeNull();
  expect(container.textContent).toContain('Eigene Fragen');
  expect(
    [...container.querySelectorAll('button')].some((item) =>
      /Erscheinungsbild bearbeiten|Edit appearance/.test(
        item.textContent ?? '',
      ),
    ),
  ).toBe(true);
  expect(
    [...container.querySelectorAll('summary')].some(
      (item) => item.textContent === 'Erscheinungsbild und Begrüßung',
    ),
  ).toBe(false);
});

it('preserves standard radio selectors, updates the live public preview, and persists event overrides only', async () => {
  const fetch = await mount(true);
  const group = container.querySelector(
    '[role="radiogroup"][aria-label="Blutgruppe"]',
  )!;
  await act(async () =>
    (
      group.querySelector('input[value="required"]') as HTMLInputElement
    ).click(),
  );
  expect(control('Blutgruppe').required).toBe(true);
  expect(container.querySelector('.registration .nb-field')).not.toBeNull();
  await act(async () => button('Änderungen speichern').click());
  const call = fetch.mock.calls.find(([, init]) => init?.method === 'PUT')!;
  expect(call[0]).toBe('/admin/events/event-one/registration-form-config');
  expect(JSON.parse(String(call[1]?.body))).toEqual({
    fields: { bloodGroup: { state: 'required' } },
  });
  expect(container.textContent).toContain('Einstellungen gespeichert.');
});
it('locks identity base fields, retains vehicle rules and immediately previews configurable modes', async () => {
  await mount(true);
  expect(container.textContent).toContain('Name und E-Mail');
  const editor = container.querySelector('.nb-app-settings-editor-columns')!;
  expect(editor.children[0]?.textContent).toContain('Name und E-Mail');
  expect(editor.children[1]?.getAttribute('aria-label')).toBe('Live-Vorschau');
  expect(editor.children[2]?.textContent).toContain('Weitere Fahrerangaben');
  for (const label of ['Hersteller', 'Modell']) {
    expect(
      container.querySelector(`[role="radiogroup"][aria-label="${label}"]`),
    ).not.toBeNull();
    expect(
      container.querySelector<HTMLInputElement>(
        `.registration [aria-label="${label}"]`,
      )?.required,
    ).toBe(true);
  }
  for (const label of ['Vorname', 'Nachname', 'E-Mail']) {
    expect(
      container.querySelector(`[role="radiogroup"][aria-label="${label}"]`),
    ).toBeNull();
    expect(
      (
        container.querySelector(
          `.registration [aria-label="${label}"]`,
        ) as HTMLInputElement
      ).required,
    ).toBe(true);
  }
  const group = container.querySelector(
    '[role="radiogroup"][aria-label="Telefon"]',
  )!;
  for (const state of ['hidden', 'optional', 'required']) {
    await act(async () =>
      group.querySelector<HTMLInputElement>(`input[value="${state}"]`)!.click(),
    );
    const preview = container.querySelector<HTMLInputElement>(
      '.registration [aria-label="Telefon"]',
    );
    if (state === 'hidden') expect(preview).toBeNull();
    else expect(preview?.required).toBe(state === 'required');
  }
});
it('discards only the active scope and retains the most recently saved draft', async () => {
  const fetch = await mount(true);
  const mode = (state: string) =>
    container.querySelector<HTMLInputElement>(
      `[role="radiogroup"][aria-label="Telefon"] input[value="${state}"]`,
    )!;
  await act(async () => mode('required').click());
  expect(container.textContent).toContain('Änderungen nur im Entwurf');
  await select(control('Geltungsbereich') as HTMLSelectElement, 'organization');
  await act(async () => mode('hidden').click());
  await act(async () => button('Verwerfen').click());
  expect(mode('optional').checked).toBe(true);
  await select(control('Geltungsbereich') as HTMLSelectElement, 'event');
  expect(mode('required').checked).toBe(true);
  await act(async () => button('Änderungen speichern').click());
  expect(button('Verwerfen').disabled).toBe(true);
  await act(async () => mode('hidden').click());
  await act(async () => button('Verwerfen').click());
  expect(mode('required').checked).toBe(true);
  expect(
    fetch.mock.calls.filter(([, init]) => init?.method === 'PUT'),
  ).toHaveLength(1);
});
it('opens existing custom fields on demand, retains edits while collapsed, and opens added fields immediately', async () => {
  await mount();
  const toggle = container.querySelector(
    '[aria-label="Eigenes Testfeld bearbeiten"]',
  ) as HTMLButtonElement;
  expect(toggle.getAttribute('aria-expanded')).toBe('false');
  expect(
    container.querySelector('.nb-app-editor-disclosure')?.hasAttribute('inert'),
  ).toBe(true);
  await act(async () => toggle.click());
  expect(toggle.getAttribute('aria-expanded')).toBe('true');
  await act(async () => (control('Pflichtfeld') as HTMLInputElement).click());
  await act(async () => toggle.click());
  await act(async () => toggle.click());
  expect((control('Pflichtfeld') as HTMLInputElement).checked).toBe(true);
  await act(async () => button('Eigenes Feld hinzufügen').click());
  expect(
    container
      .querySelector('[aria-label="Neues Feld bearbeiten"]')
      ?.getAttribute('aria-expanded'),
  ).toBe('true');
  await act(async () => button('Eigenes Feld entfernen').click());
  expect(
    container.querySelector('[aria-label="Eigenes Testfeld bearbeiten"]'),
  ).toBeNull();
});
it('keeps custom field type conversions and payment controls functional', async () => {
  const fetch = await mount();
  await act(async () =>
    (
      container.querySelector(
        '[aria-label="Eigenes Testfeld bearbeiten"]',
      ) as HTMLButtonElement
    ).click(),
  );
  await select(control('Typ') as HTMLSelectElement, 'select');
  expect(control('Optionen · je Zeile Wert|Deutsch|English').value).toBe(
    'option-1|Option 1|Option 1',
  );
  await select(control('Typ') as HTMLSelectElement, 'text');
  expect(control('Optionen · je Zeile Wert|Deutsch|English')).toBeUndefined();
  const card = [...container.querySelectorAll('label')]
    .find(
      (label) => label.textContent === 'Karte (inkl. Apple Pay und Google Pay)',
    )
    ?.querySelector('input');
  if (!card) throw new Error('Missing card method');
  const wasChecked = card.checked;
  await act(async () => card.click());
  await select(control('Geltungsbereich') as HTMLSelectElement, 'organization');
  await act(async () =>
    (
      control('Karte (inkl. Apple Pay und Google Pay)') as HTMLInputElement
    ).click(),
  );
  await act(async () => button('Änderungen speichern').click());
  const call = fetch.mock.calls.find(([, init]) => init?.method === 'PUT')!;
  expect(call[0]).toBe('/admin/organization/registration-form-config');
  expect(
    JSON.parse(String(call[1]?.body)).payments.onlineMethods.includes('card'),
  ).toBe(!wasChecked);
});
it('announces save failures as alerts and successes as status messages', async () => {
  await mount(false, true);
  await act(async () => button('Änderungen speichern').click());
  const alert = container.querySelector('[role="alert"]');
  expect(alert?.textContent).toBe('Speichern momentan nicht möglich.');
  expect(alert?.className).toContain('nb-app-notice-error');
  act(() => root.unmount());
  container.remove();
  await mount();
  await act(async () => button('Änderungen speichern').click());
  expect(container.querySelector('[role="alert"]')).toBeNull();
  expect(container.querySelector('[role="status"]')?.className).toContain(
    'nb-app-notice-success',
  );
});

it('preserves legacy full copies without loss until each area is explicitly reset', async () => {
  const legacy = {
    ...defaultRegistrationFormConfig,
    welcomeText: 'Legacy welcome',
    organizerNotice: 'Keep this notice',
  };
  const fetch = await mount(false, false, legacy);
  await act(async () => button('Änderungen speichern').click());
  let writes = fetch.mock.calls.filter(([, init]) => init?.method === 'PUT');
  expect(JSON.parse(String(writes[0]![1]?.body))).toEqual(legacy);
  const reset = container.querySelector(
    '[aria-label="Begrüßung: Von Organisation übernehmen"]',
  ) as HTMLButtonElement;
  await act(async () => reset.click());
  await act(async () => button('Änderungen speichern').click());
  writes = fetch.mock.calls.filter(([, init]) => init?.method === 'PUT');
  const remaining: Record<string, unknown> = { ...legacy };
  delete remaining.welcomeText;
  expect(JSON.parse(String(writes[1]![1]?.body))).toEqual(remaining);
});
it('can clear every event override and save an empty inheritance patch', async () => {
  const fetch = await mount(false, false, defaultRegistrationFormConfig);
  for (const reset of container.querySelectorAll<HTMLButtonElement>(
    'button[aria-label$=": Von Organisation übernehmen"]',
  )) {
    await act(async () => reset.click());
  }
  await act(async () => button('Änderungen speichern').click());
  const call = fetch.mock.calls.find(([, init]) => init?.method === 'PUT')!;
  expect(JSON.parse(String(call[1]?.body))).toEqual({});
});
it('does not copy event overrides when saving organization changes', async () => {
  const fetch = await mount(true);
  const required = container.querySelector(
    '[role="radiogroup"][aria-label="Blutgruppe"] input[value="required"]',
  ) as HTMLInputElement;
  await act(async () => required.click());
  await select(control('Geltungsbereich') as HTMLSelectElement, 'organization');
  await act(async () => button('Änderungen speichern').click());
  await select(control('Geltungsbereich') as HTMLSelectElement, 'event');
  expect(
    (
      container.querySelector(
        '[role="radiogroup"][aria-label="Blutgruppe"] input[value="required"]',
      ) as HTMLInputElement
    ).checked,
  ).toBe(true);
  await act(async () => button('Änderungen speichern').click());
  const writes = fetch.mock.calls.filter(([, init]) => init?.method === 'PUT');
  expect(JSON.parse(String(writes[1]![1]?.body))).toEqual({
    fields: { bloodGroup: { state: 'required' } },
  });
});
it('keeps payment methods and the refund rule out of the embedded form-field view', async () => {
  await mount(true);
  expect(container.textContent).not.toContain(
    'Zahlungsarten für diese Veranstaltung',
  );
  expect(container.textContent).not.toContain('automatisch erstatten');
  expect(container.textContent).not.toContain('Zahlungsarten');
  act(() => root.unmount());
  container.remove();
  await mount(false);
  expect(container.textContent).toContain(
    'Zahlungsarten für diese Veranstaltung',
  );
});

it('reloads refund drafts when switching scope or inheriting organization payments', async () => {
  await mount(false, false, {
    payments: {
      ...defaultRegistrationFormConfig.payments,
      refundPolicy: {
        enabled: true,
        tiers: [{ daysBefore: 28, percent: 75 }],
        rejectedPercent: 80,
      },
    },
  });
  const refund = () =>
    [...container.querySelectorAll<HTMLInputElement>('input')].find((input) =>
      input.closest('label')?.textContent?.startsWith('Erstattung in %'),
    )!;
  expect(refund().value).toBe('75');
  await act(async () => {
    Object.getOwnPropertyDescriptor(
      HTMLInputElement.prototype,
      'value',
    )!.set!.call(refund(), '');
    refund().dispatchEvent(new Event('input', { bubbles: true }));
  });
  await select(control('Geltungsbereich') as HTMLSelectElement, 'organization');
  await act(async () => button('Änderungen speichern').click());
  expect(container.textContent).toContain('Einstellungen gespeichert.');
  await select(control('Geltungsbereich') as HTMLSelectElement, 'event');
  expect(refund().value).toBe('75');
  await act(async () =>
    container
      .querySelector<HTMLButtonElement>(
        '[aria-label="Zahlungsarten: Von Organisation übernehmen"]',
      )!
      .click(),
  );
  expect(container.textContent).not.toContain('Stufe hinzufügen');
  await act(async () =>
    (
      control(
        'Online-Zahlungen bei Absage automatisch erstatten',
      ) as HTMLInputElement
    ).click(),
  );
  expect(container.textContent).not.toContain('Stufe entfernen');
});

it('configures participant change rights beside field visibility and persists only changed rights', async () => {
  const fetch = await mount();
  await select(
    control('Telefon · Änderung nach Nennung') as HTMLSelectElement,
    'approval',
  );
  await select(
    control('Nachname · Änderung nach Nennung') as HTMLSelectElement,
    'free',
  );
  await act(async () => button('Änderungen speichern').click());
  const call = fetch.mock.calls.find(([, init]) => init?.method === 'PUT')!;
  expect(JSON.parse(String(call[1]?.body))).toEqual({
    changeRights: { phone: 'approval', lastName: 'free' },
  });
  for (const label of [
    'Sportlicher Werdegang',
    'Hinweise an den Veranstalter',
    'Hersteller',
    'Modell',
    'Baujahr',
    'Fahrzeugbild',
  ]) {
    expect(container.textContent).toContain(label);
  }
});
it('shows field notes where they belong and no repeated section heading', async () => {
  await mount(true, false, {
    fields: { dateOfBirth: { state: 'optional' } },
  });
  const dobRow = [...container.querySelectorAll('.nb-app-value-row')].find(
    (row) => row.textContent?.startsWith('Geburtsdatum'),
  )!;
  expect(dobRow.querySelector('.nb-app-value-hint')?.textContent).toContain(
    'Alter und Erziehungsberechtigte werden nur geprüft',
  );
  expect(container.querySelectorAll('.nb-app-value-hint').length).toBe(1);
  const health = [...container.querySelectorAll('details')].find(
    (item) =>
      item.querySelector('summary')?.textContent === 'Notfall und Gesundheit',
  )!;
  expect(health.textContent).toContain(
    'Änderungsrechte gelten nach dem Absenden',
  );
  for (const title of [
    'Weitere Fahrerangaben',
    'Fahrzeug und Start',
    'Notfall und Gesundheit',
  ]) {
    expect(
      [...container.querySelectorAll('h2')].filter(
        (heading) => heading.textContent === title,
      ),
    ).toHaveLength(0);
    expect(
      [...container.querySelectorAll('summary')].filter(
        (summary) => summary.textContent === title,
      ),
    ).toHaveLength(1);
  }
});
it('offers the public form in a new tab only for a published event', async () => {
  await mountWith({ slug: 'sommer-2027', status: 'open' });
  const link = container.querySelector<HTMLAnchorElement>(
    'a.nb-app-btn-primary',
  )!;
  expect(link.textContent).toBe('Formular öffnen');
  expect(link.getAttribute('href')).toBe('/events/sommer-2027/register');
  expect(link.target).toBe('_blank');
  expect(link.rel).toContain('noopener');
  act(() => root.unmount());
  container.remove();
  await mountWith({ slug: 'sommer-2027', status: 'draft' });
  const preview = container.querySelector<HTMLAnchorElement>(
    'a.nb-app-btn-primary',
  )!;
  expect(preview.textContent).toBe('Formular-Vorschau');
  expect(preview.getAttribute('href')).toBe(
    '/app/events/sommer-2027/settings/form/preview',
  );
});

it('offers only event scope to event members and saves a sparse field override', async () => {
  const fetch = await mount(true, false, {}, false, undefined, true);
  const scope = control('Geltungsbereich') as HTMLSelectElement;
  expect([...scope.options].map((option) => option.value)).toEqual(['event']);
  expect(container.textContent).toContain('Vom Verein geerbt.');
  expect(container.textContent).toContain(
    'Änderungen gelten nur für diese Veranstaltung.',
  );
  const group = container.querySelector(
    '[role="radiogroup"][aria-label="Telefon"]',
  )!;
  await act(async () =>
    (
      group.querySelector('input[value="required"]') as HTMLInputElement
    ).click(),
  );
  await act(async () => button('Änderungen speichern').click());
  const writes = fetch.mock.calls.filter(([, init]) => init?.method === 'PUT');
  expect(writes).toHaveLength(1);
  expect(writes[0]![0]).toBe(
    '/admin/events/event-one/registration-form-config',
  );
  expect(JSON.parse(String(writes[0]![1]?.body))).toEqual({
    fields: { phone: { state: 'required' } },
  });
  expect(
    fetch.mock.calls.some(([url]) => url.includes('/admin/organization/')),
  ).toBe(false);
});

it('keeps legacy event asset overrides closed without exposing a broken save', async () => {
  await mount(
    true,
    false,
    { branding: { logoLightObjectId: '00000000-0000-4000-8000-000000000001' } },
    false,
    undefined,
    true,
  );
  expect(container.textContent).toContain('eigene Bildverweise');
  expect(container.querySelector('button,input,textarea')).toBeNull();
});

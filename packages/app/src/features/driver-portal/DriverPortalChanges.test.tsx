// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DriverPortal } from './DriverPortal.js';
import { DriverPortalChanges } from './DriverPortalChanges.js';
import { countryOptions } from '../../shared/registration-fields/index.js';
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
  startNumber: null,
  vehicle: 'Auto',
  documents: [],
  values: {
    phone: '123',
    firstName: 'Test',
    displacement: 1990,
    bloodGroup: 'A+',
    emergencyContact: { name: 'Ada', phone: '456' },
  },
};
const request = {
  id: 'change',
  entryId: 'one',
  eventId: 'event',
  fieldKey: 'displacement' as const,
  oldValue: 1990,
  newValue: 1800,
  status: 'pending' as const,
  requestedAt: '2026-12-01T10:00:00Z',
  decidedAt: null,
  decidedBy: null,
  decisionReason: null,
};
const base: View = {
  eventName: 'Testfahrt',
  startsOn: '2027-05-01',
  endsOn: '2027-05-02',
  entries: [entry],
  messages: [],
  payment: null,
  healthConsent: true,
  changeRights: {
    phone: 'free',
    firstName: 'locked',
    displacement: 'approval',
    bloodGroup: 'locked',
    emergencyContact: 'free',
  },
  changes: [],
};
let root: Root;
let container: HTMLDivElement;
let current: View;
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
  current = structuredClone(base);
  fetchMock.mockImplementation(async (_url, options) => {
    if (options?.method === 'PATCH')
      return response({ applied: ['phone'], requested: ['displacement'] });
    if (options?.method === 'POST' || options?.method === 'DELETE')
      return response({});
    return response(current);
  });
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
const input = (label: string) =>
  container.querySelector<HTMLInputElement>(`input[aria-label="${label}"]`)!;
async function change(label: string, value: string) {
  await act(async () => {
    Object.getOwnPropertyDescriptor(
      HTMLInputElement.prototype,
      'value',
    )!.set!.call(input(label), value);
    input(label).dispatchEvent(new Event('input', { bubbles: true }));
  });
}
async function click(label: string) {
  const button = [...document.querySelectorAll('button')].find(
    (item) => item.textContent === label,
  );
  expect(button).toBeTruthy();
  await act(async () => button!.click());
}
async function submit() {
  await act(async () =>
    container
      .querySelector('form')!
      .dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })),
  );
}

describe('participant change rights', () => {
  it('uses the registration country list and submits ISO country values', async () => {
    const save = vi.fn(async () => true);
    const countryEntry = { ...entry, values: { country: 'DE' } };
    await act(async () =>
      root.render(
        <DriverPortalChanges
          entry={countryEntry}
          view={{ ...base, changeRights: { country: 'approval' } }}
          working={false}
          showHealthDelete={false}
          actions={{
            save,
            withdraw: async () => {},
            deleteHealth: async () => true,
          }}
        />,
      ),
    );
    const select = container.querySelector('select')!;
    expect(
      [...select.options]
        .slice(1)
        .map((option) => ({ code: option.value, label: option.text })),
    ).toEqual(countryOptions('de'));
    expect(select.value).toBe('DE');
    await act(async () => {
      select.value = 'AT';
      select.dispatchEvent(new Event('change', { bubbles: true }));
    });
    await submit();
    expect(save).toHaveBeenCalledWith('one', { country: 'AT' });
  });

  it('shows invalid values beside the field without a correction banner', async () => {
    await render();
    await change('Hubraum (ccm)', '-1');
    await submit();
    const field = input('Hubraum (ccm)');
    expect(field.getAttribute('aria-invalid')).toBe('true');
    expect(
      document.getElementById(field.getAttribute('aria-describedby')!)
        ?.textContent,
    ).toContain('Bitte prüfe das Feld Hubraum');
    expect(container.querySelector('form .nb-banner')).toBeNull();
    expect(
      fetchMock.mock.calls.some(([, options]) => options?.method === 'PATCH'),
    ).toBe(false);
    await change('Hubraum (ccm)', '1800');
    expect(field.getAttribute('aria-invalid')).toBeNull();
  });

  it('allows integration to hide requests while keeping them visible by default', async () => {
    const actions = {
      save: async () => true,
      withdraw: async () => {},
      deleteHealth: async () => true,
    };
    const view = { ...base, changes: [request] };
    await act(async () =>
      root.render(
        <DriverPortalChanges
          entry={entry}
          view={view}
          working={false}
          actions={actions}
          showHealthDelete={false}
        />,
      ),
    );
    expect(container.textContent).toContain('Wartet auf Freigabe');
    await act(async () =>
      root.render(
        <DriverPortalChanges
          entry={entry}
          view={view}
          working={false}
          actions={actions}
          showHealthDelete={false}
          showRequests={false}
        />,
      ),
    );
    expect(container.textContent).not.toContain('Wartet auf Freigabe');
    expect(input('Telefon')).not.toBeNull();
  });

  it('shows distinct-person errors beside the edited contact fields and clears them live', async () => {
    await render();
    await change('Name Notfallkontakt', '  test   fahrer ');
    expect(input('Name Notfallkontakt').getAttribute('aria-invalid')).toBe(
      'true',
    );
    expect(container.textContent).toContain('andere Person als der Fahrer');
    await submit();
    expect(
      fetchMock.mock.calls.some(([, options]) => options?.method === 'PATCH'),
    ).toBe(false);
    await change('Name Notfallkontakt', 'Bea');
    expect(
      input('Name Notfallkontakt').getAttribute('aria-invalid'),
    ).toBeNull();
    await change('Telefon Notfallkontakt', '1 2 3');
    expect(input('Telefon Notfallkontakt').getAttribute('aria-invalid')).toBe(
      'true',
    );
    await change('Telefon Notfallkontakt', '456');
    expect(
      input('Telefon Notfallkontakt').getAttribute('aria-invalid'),
    ).toBeNull();
    await change('Telefon', '456');
    expect(input('Telefon').getAttribute('aria-invalid')).toBe('true');
    await change('Telefon', '789');
    expect(input('Telefon').getAttribute('aria-invalid')).toBeNull();
  });
  it('shows passenger conflict codes only after submission and clears them on field edits', async () => {
    current.entries = [
      { ...entry, values: { ...entry.values, lastName: 'Fahrer' } },
    ];
    current.changeRights = {
      ...current.changeRights,
      firstName: 'free',
      lastName: 'free',
    };
    fetchMock.mockImplementation(async (_url, options) =>
      options?.method === 'PATCH'
        ? response(
            {
              error: 'distinct_participants',
              violations: [
                String(options.body).includes('Bea Test')
                  ? 'passengerMatchesEmergencyContact'
                  : 'passengerMatchesDriver',
              ],
            },
            422,
          )
        : response(current),
    );
    await render();
    await change('Name Notfallkontakt', 'Bea Test');
    expect(
      input('Name Notfallkontakt').getAttribute('aria-invalid'),
    ).toBeNull();
    await submit();
    expect(input('Name Notfallkontakt').getAttribute('aria-invalid')).toBe(
      'true',
    );
    expect(input('Name Notfallkontakt').value).toBe('Bea Test');
    await change('Telefon', '789');
    await change('Telefon Notfallkontakt', '567');
    expect(input('Name Notfallkontakt').getAttribute('aria-invalid')).toBe(
      'true',
    );
    await change('Name Notfallkontakt', 'Andere Person');
    expect(
      input('Name Notfallkontakt').getAttribute('aria-invalid'),
    ).toBeNull();
    await change('Vorname', 'Bea');
    await change('Nachname', 'Test');
    expect(input('Nachname').getAttribute('aria-invalid')).toBeNull();
    await submit();
    expect(input('Nachname').getAttribute('aria-invalid')).toBe('true');
    await change('Nachname', 'Anders');
    expect(input('Nachname').getAttribute('aria-invalid')).toBeNull();
  });

  it('renders exactly one independent health erasure action in the active portal', async () => {
    await render();
    expect(container.querySelector('.driver-portal-correction')).not.toBeNull();
    expect(
      [...container.querySelectorAll('button')].filter(
        (button) => button.textContent === 'Gesundheitsdaten löschen',
      ),
    ).toHaveLength(1);
  });

  it('labels rights before editing and sends only changed values, with numeric approval values typed correctly', async () => {
    await render();
    expect(container.textContent).toContain('Frei änderbar');
    expect(container.textContent).toContain('Freigabe nötig');
    expect(container.textContent).toContain('Gesperrt');
    expect(input('Vorname').disabled).toBe(true);
    await change('Telefon', '789');
    await change('Hubraum (ccm)', '1800');
    current = {
      ...current,
      changes: [request],
      entries: [{ ...entry, values: { ...entry.values, phone: '789' } }],
    };
    await submit();
    const patch = fetchMock.mock.calls.find(
      ([, options]) => options?.method === 'PATCH',
    )!;
    expect(patch[0]).toBe('/public/driver-portal/entries/one');
    expect(JSON.parse(String(patch[1]!.body))).toEqual({
      changes: { phone: '789', displacement: 1800 },
    });
    expect(input('Hubraum (ccm)').value).toBe('1990');
    expect(input('Telefon').value).toBe('789');
    expect(container.textContent).toContain('Wartet auf Freigabe');
    expect(container.textContent).toContain('Beantragt: 1800');
    expect(container.textContent).toContain(
      'Bis dahin gilt der bisherige Wert',
    );
    await submit();
    expect(
      fetchMock.mock.calls.filter(([, options]) => options?.method === 'PATCH'),
    ).toHaveLength(1);
  });

  it('keeps unsaved input after a refusal and validates the two-part emergency contact', async () => {
    await render();
    await change('Name Notfallkontakt', '');
    await submit();
    expect(container.textContent).toContain(
      'Bitte prüfe das Feld Notfallkontakt',
    );
    expect(
      fetchMock.mock.calls.some(([, options]) => options?.method === 'PATCH'),
    ).toBe(false);
    await change('Name Notfallkontakt', 'Bea');
    fetchMock.mockImplementation(async (_url, options) =>
      options?.method === 'PATCH' ? response({}, 422) : response(current),
    );
    await submit();
    expect(input('Name Notfallkontakt').value).toBe('Bea');
    expect(container.textContent).toContain(
      'Deine Angaben konnten nicht gespeichert werden',
    );
  });

  it('shows decisions with reasons and lets only pending requests be withdrawn', async () => {
    current.changes = [
      request,
      {
        ...request,
        id: 'rejected',
        status: 'rejected',
        decidedBy: 'Nennbüro',
        decidedAt: '2026-12-02T10:00:00Z',
        decisionReason: 'Papiere fehlen',
      },
      { ...request, id: 'accepted', status: 'accepted' },
    ];
    await render();
    expect(container.textContent).toContain('Papiere fehlen');
    expect(container.textContent).toContain('Nennbüro');
    expect(container.textContent).toContain('Freigegeben');
    expect(
      [...container.querySelectorAll('button')].filter(
        (button) => button.textContent === 'Antrag zurücknehmen',
      ),
    ).toHaveLength(1);
    current.changes = [];
    await click('Antrag zurücknehmen');
    expect(
      fetchMock.mock.calls.find(([url]) =>
        String(url).endsWith('/changes/change/withdraw'),
      )?.[1]?.method,
    ).toBe('POST');
    expect(container.textContent).toContain(
      'Der Änderungsantrag wurde zurückgenommen',
    );
  });

  it('keeps archive erasure outside the hidden corrections form and requires confirmation', async () => {
    current.eventStatus = 'archived';
    current.stepUpLocked = false;
    await render();
    expect(container.querySelector('.driver-portal-correction')).toBeNull();
    expect(container.textContent).not.toContain('Änderungen speichern');
    expect(container.textContent).not.toContain('Nennung zurückziehen');
    await click('Gesundheitsdaten löschen');
    expect(
      fetchMock.mock.calls.some(([, options]) => options?.method === 'DELETE'),
    ).toBe(false);
    await click('Behalten');
    expect(
      fetchMock.mock.calls.some(([, options]) => options?.method === 'DELETE'),
    ).toBe(false);
    await click('Gesundheitsdaten löschen');
    await click('Ja, Gesundheitsdaten löschen');
    expect(
      fetchMock.mock.calls.find(([url]) =>
        String(url).endsWith('/health-data'),
      )?.[1]?.method,
    ).toBe('DELETE');
    expect(container.textContent).toContain(
      'Deine Gesundheitsdaten wurden gelöscht',
    );
  });

  it('renews expired archived deletion verification and allows retry without opening edits', async () => {
    current.eventStatus = 'archived';
    current.stepUpLocked = true;
    current.stepUpChallenge = { kind: 'code', attemptsLeft: 0 };
    let verified = false;
    fetchMock.mockImplementation(async (url, options) => {
      if (String(url).endsWith('/step-up/confirm')) {
        verified = true;
        return response({ confirmed: true });
      }
      if (options?.method === 'DELETE')
        return response({}, verified ? 200 : 403);
      if (options?.method === 'POST') return response({ sent: true });
      return response(current);
    });
    await render();
    await click('Gesundheitsdaten löschen');
    await click('Ja, Gesundheitsdaten löschen');
    expect(
      document.body.querySelector('input[autocomplete="one-time-code"]'),
    ).not.toBeNull();
    expect(container.textContent).not.toContain(
      'Deine Gesundheitsdaten wurden gelöscht',
    );
    const code = document.body.querySelector<HTMLInputElement>(
      'input[autocomplete="one-time-code"]',
    )!;
    await act(async () => {
      Object.getOwnPropertyDescriptor(
        HTMLInputElement.prototype,
        'value',
      )!.set!.call(code, '123456');
      code.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await click('Anzeigen');
    await click('Ja, Gesundheitsdaten löschen');
    expect(container.textContent).toContain(
      'Deine Gesundheitsdaten wurden gelöscht',
    );
    expect(container.querySelector('.driver-portal-correction')).toBeNull();
    expect(current.stepUpLocked).toBe(true);
  });

  it('clears unsaved health drafts after erasure while preserving unrelated changes', async () => {
    await render();
    await change('Telefon', '789');
    await change('Name Notfallkontakt', 'Unsaved health value');
    await click('Gesundheitsdaten löschen');
    current.entries = [
      {
        ...entry,
        values: {
          ...entry.values,
          bloodGroup: null,
          emergencyContact: { name: null, phone: null },
        },
      },
    ];
    await click('Ja, Gesundheitsdaten löschen');
    expect(input('Telefon').value).toBe('789');
    expect(input('Name Notfallkontakt').value).toBe('');
  });

  it.each([true, false])(
    'allows confirmed health deletion even when withdrawn and consent is %s',
    async (healthConsent) => {
      current.healthConsent = healthConsent;
      current.entries = [{ ...entry, statusCategory: 'withdrawn' }];
      await render();
      expect(container.textContent).not.toContain('Änderungen speichern');
      await click('Gesundheitsdaten löschen');
      expect(
        fetchMock.mock.calls.some(
          ([, options]) => options?.method === 'DELETE',
        ),
      ).toBe(false);
      await click('Ja, Gesundheitsdaten löschen');
      expect(
        fetchMock.mock.calls.find(([url]) =>
          String(url).endsWith('/health-data'),
        )?.[1]?.method,
      ).toBe('DELETE');
      expect(container.textContent).toContain(
        'Deine Gesundheitsdaten wurden gelöscht',
      );
    },
  );

  it.each([
    [429, 'Zu viele Löschversuche'],
    [503, 'Die Löschung ist vorübergehend nicht verfügbar'],
  ])(
    'explains health deletion failure %s and permits retry',
    async (status, message) => {
      fetchMock.mockImplementation(async (_url, options) =>
        options?.method === 'DELETE' ? response({}, status) : response(current),
      );
      await render();
      await click('Gesundheitsdaten löschen');
      await click('Ja, Gesundheitsdaten löschen');
      expect(container.textContent).toContain(message);
      expect(container.textContent).not.toContain(
        'Deine Gesundheitsdaten wurden gelöscht',
      );
      const retry = [...document.body.querySelectorAll('button')].find(
        (button) => button.textContent === 'Ja, Gesundheitsdaten löschen',
      );
      expect(retry).toBeDefined();
      expect(retry!.disabled).toBe(false);
    },
  );

  it('hides health values and requests without consent even if accidentally returned', async () => {
    current.healthConsent = false;
    current.changes = [
      {
        ...request,
        fieldKey: 'emergencyContact',
        oldValue: { name: 'Secret Old', phone: '123' },
        newValue: { name: 'Secret New', phone: '456' },
      },
    ];
    await render();
    expect(input('Name Notfallkontakt')).toBeNull();
    expect(container.textContent).not.toContain('Secret');
    expect(
      [...container.querySelectorAll('label')].filter((label) =>
        label.textContent?.startsWith('Blutgruppe'),
      ),
    ).toHaveLength(0);
    expect(container.textContent).toContain('Ohne Einwilligung');
  });
});

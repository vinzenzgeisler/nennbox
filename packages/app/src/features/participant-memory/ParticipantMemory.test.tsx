// @vitest-environment jsdom
import { act, StrictMode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MemorySettings } from './MemorySettings.js';
import { MemoryOffer } from './MemoryOffer.js';
import { MemoryAccess } from './MemoryAccess.js';
import { ParticipantMemoryPage } from './ParticipantMemoryPage.js';
import { memoryDraft } from './memoryDraft.js';
import type { ParticipantMemoryView } from '@nennbox/contracts';
const vehicle = '10000000-0000-4000-8000-000000000001';
const document = '10000000-0000-4000-8000-000000000002';
const entry = '10000000-0000-4000-8000-000000000003';
const consent = {
  granted: false,
  grantedAt: null,
  wordingVersion: 'v1',
  terms: {
    de: 'Eigener freiwilliger Zweck, keine Gesundheitsdaten.',
    en: 'Separate optional purpose, no health data.',
  },
};
const management = { consent, retentionDays: 730, vehicles: [] };
const offer: ParticipantMemoryView = {
  consent: { ...consent, granted: true },
  offer: {
    source: {
      eventName: 'Bergpreis 2026',
      eventStartsOn: '2026-06-01',
      capturedAt: '2026-06-02T00:00:00Z',
    },
    driver: [
      { key: 'firstName', preview: 'Paul' },
      { key: 'phone', preview: '+49 171 1234567' },
      { key: 'licenseNumber', preview: '••••1234' },
      { key: 'bloodGroup', preview: 'PRIVATE' },
    ],
    vehicles: [
      {
        id: vehicle,
        label: 'Yamaha TZ 250',
        fields: [
          { key: 'make', preview: 'Yamaha' },
          { key: 'vin', preview: '••••1234' },
        ],
      },
    ],
    documents: [
      {
        id: document,
        typeKey: 'licence',
        typeName: 'Fahrerlizenz',
        fileName: 'lizenz.pdf',
        validUntil: '2030-12-31',
      },
    ],
  },
};
const response = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
let root: Root;
let container: HTMLDivElement;
const fetchMock = vi.fn<typeof fetch>();
beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.stubGlobal('fetch', fetchMock);
  fetchMock.mockReset();
  history.replaceState(null, '', '/participant-memory');
  container = window.document.createElement('div');
  window.document.body.append(container);
  root = createRoot(container);
});
afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
});
const button = (label: string) =>
  [...container.querySelectorAll('button')].find(
    (item) => item.textContent?.trim() === label,
  )!;
const click = async (label: string) => act(async () => button(label).click());
const render = async (node: React.ReactNode) =>
  act(async () => root.render(node));

describe('participant memory settings', () => {
  it('requires an unchecked own-purpose consent and sends exactly its displayed wording version', async () => {
    fetchMock.mockImplementation(async (url) =>
      String(url).endsWith('/manage')
        ? response(management)
        : response({ granted: true }),
    );
    await render(<MemorySettings locale="de" />);
    expect(button('Einwilligung speichern').disabled).toBe(true);
    expect(container.textContent).toContain('730 Tage seit letzter Nutzung');
    await act(async () =>
      container
        .querySelector<HTMLInputElement>('input[type=checkbox]')!
        .click(),
    );
    await click('Einwilligung speichern');
    const request = fetchMock.mock.calls.find(([url]) =>
      String(url).endsWith('/consent'),
    )!;
    expect(JSON.parse(String(request[1]!.body))).toEqual({
      wordingVersion: 'v1',
    });
    expect(container.textContent).toContain('Einwilligung gespeichert.');
  });
  it('asks anew when wording changes and does not silently retain the old tick', async () => {
    let reads = 0;
    fetchMock.mockImplementation(async (url) =>
      String(url).endsWith('/manage')
        ? response({
            ...management,
            consent: {
              ...consent,
              wordingVersion: ++reads === 1 ? 'v1' : 'v2',
            },
          })
        : response({}, 409),
    );
    await render(<MemorySettings locale="de" />);
    await act(async () =>
      container
        .querySelector<HTMLInputElement>('input[type=checkbox]')!
        .click(),
    );
    await click('Einwilligung speichern');
    expect(container.textContent).toContain('der Wortlaut hat sich geändert');
    expect(
      container.querySelector<HTMLInputElement>('input[type=checkbox]')!
        .checked,
    ).toBe(false);
    expect(button('Einwilligung speichern').disabled).toBe(true);
  });
  it('requires deletion confirmation, preserves data on failure and shows success only after the server confirms', async () => {
    let deleted = false;
    let fail = true;
    fetchMock.mockImplementation(async (url) => {
      if (String(url).endsWith('/manage'))
        return response(
          deleted
            ? management
            : {
                ...management,
                consent: { ...consent, granted: true },
                vehicles: [
                  { id: vehicle, label: 'Yamaha TZ 250', description: '1981' },
                ],
              },
        );
      if (fail) return response({}, 503);
      deleted = true;
      return response({ revoked: true });
    });
    await render(<MemorySettings locale="de" />);
    await click('Gespeicherte Angaben löschen');
    expect(
      fetchMock.mock.calls.filter(([url]) => String(url).endsWith('/revoke')),
    ).toHaveLength(0);
    await click('Löschen und widerrufen');
    expect(container.textContent).toContain('Yamaha TZ 250');
    expect(container.textContent).toContain(
      'keine erfolgreiche Löschung bestätigt',
    );
    fail = false;
    await click('Löschen und widerrufen');
    expect(container.textContent).not.toContain('Yamaha TZ 250');
    expect(container.textContent).toContain('Gespeicherte Angaben gelöscht.');
  });
  it('renders the same neutral request answer without a shared-address or known-person hint', async () => {
    fetchMock.mockResolvedValue(response({ accepted: true }));
    await render(<MemoryAccess locale="de" />);
    await act(async () =>
      container
        .querySelector('form')!
        .dispatchEvent(
          new Event('submit', { bubbles: true, cancelable: true }),
        ),
    );
    expect(container.textContent).toContain(
      'Die Antwort ist für alle Adressen gleich',
    );
    expect(container.textContent).not.toMatch(
      /bekannt|gemeinsam genutzt|andere Person gefunden/,
    );
    const [, init] = fetchMock.mock.calls[0]!;
    expect(JSON.parse(String(init!.body))).toEqual({ email: '', locale: 'de' });
  });
});

describe('participant memory offer', () => {
  it('never takes automatically; shows separate masked previews and sends only selected safe fields', async () => {
    const use = vi.fn();
    fetchMock.mockResolvedValue(
      response({
        driver: { firstName: 'Paul' },
        vehicles: [],
        passenger: { firstName: 'NO' },
      }),
    );
    await render(
      <MemoryOffer
        view={offer}
        locale="de"
        eventSlug="race"
        onUse={use}
        onSkip={() => {}}
      />,
    );
    expect(fetchMock).not.toHaveBeenCalled();
    expect(container.textContent).toContain('••••1234');
    expect(container.textContent).not.toContain('PRIVATE');
    for (const input of container.querySelectorAll<HTMLInputElement>(
      'input[type=checkbox]',
    )) {
      if (input.closest('label')!.textContent !== 'Vorname')
        await act(async () => input.click());
    }
    await click('Ausgewählte Angaben übernehmen');
    expect(JSON.parse(String(fetchMock.mock.calls[0]![1]!.body))).toEqual({
      eventSlug: 'race',
      driver: ['firstName'],
      vehicles: [],
      documents: [],
    });
    expect(use.mock.calls[0]![0]).toMatchObject({
      firstName: 'Paul',
      bloodGroup: '',
      accepted: {},
      vehicles: [],
    });
  });
  it('selects a specific vehicle even beyond the first eight and hides unsupported form controls', async () => {
    const vehicles = Array.from({ length: 9 }, (_, index) => ({
      id: '10000000-0000-4000-8000-' + String(index + 1).padStart(12, '0'),
      label: 'Vehicle ' + (index + 1),
      fields: [
        { key: 'make', preview: 'Make ' + (index + 1) },
        { key: 'vin', preview: 'UNSUPPORTED' },
      ],
    }));
    fetchMock.mockResolvedValue(response({ driver: {}, vehicles: [] }));
    await render(
      <MemoryOffer
        view={{ ...offer, offer: { ...offer.offer!, vehicles } }}
        locale="de"
        eventSlug="race"
        selectedVehicle={vehicles[8]!.id}
        onUse={() => {}}
        onSkip={() => {}}
      />,
    );
    expect(container.textContent).toContain('Vehicle 9');
    expect(container.textContent).not.toContain('Vehicle 1');
    expect(container.textContent).not.toContain('UNSUPPORTED');
    await click('Ausgewählte Angaben übernehmen');
    expect(
      JSON.parse(String(fetchMock.mock.calls[0]![1]!.body)).vehicles,
    ).toEqual([{ id: vehicles[8]!.id, fields: ['make'] }]);
  });
  it('only offers document selection with an explicit target and binds each selected reference to it', async () => {
    fetchMock.mockResolvedValue(
      response({
        driver: {},
        vehicles: [],
        documents: [{ id: document, entryId: entry, entryDocumentId: entry }],
      }),
    );
    await render(
      <MemoryOffer
        view={offer}
        locale="de"
        eventSlug="race"
        entryId={entry}
        onUse={() => {}}
        onSkip={() => {}}
      />,
    );
    for (const input of container.querySelectorAll<HTMLInputElement>(
      'input[type=checkbox]',
    ))
      await act(async () => input.click());
    await click('Ausgewählte Angaben übernehmen');
    const body = JSON.parse(String(fetchMock.mock.calls[0]![1]!.body));
    expect(body.documents).toEqual([{ id: document, entryId: entry }]);
    expect(container.textContent).toContain(
      'Ausgewählte Unterlagen übernommen',
    );
  });
  it('does not copy health, third-party data, old consents, class or number into a new form', () => {
    const draft = memoryDraft({
      driver: {
        firstName: 'Paul',
        bloodGroup: 'A+',
        emergencyContactPhone: 'PRIVATE',
      },
      vehicles: [
        {
          id: vehicle,
          values: {
            make: 'Yamaha',
            passengerFirstName: 'PRIVATE',
            requestedStartNumber: '99',
            classId: 'old',
          },
        },
      ],
    });
    expect(draft).toMatchObject({
      firstName: 'Paul',
      bloodGroup: '',
      emergencyContactPhone: '',
      accepted: {},
      email: '',
    });
    expect(draft.vehicles[0]).toMatchObject({
      make: 'Yamaha',
      passengerFirstName: '',
      requestedStartNumber: '',
      classId: '',
    });
    expect(JSON.stringify(draft)).not.toContain('PRIVATE');
  });
});

describe('memory mail routes', () => {
  it('never reads an older session when a new bearer is invalid', async () => {
    history.replaceState(
      null,
      '',
      '/participant-memory?event=race#token=' + 'b'.repeat(43),
    );
    fetchMock.mockImplementation(async (url) =>
      String(url).endsWith('/redeem')
        ? response({}, 404)
        : response(management),
    );
    await render(
      <ParticipantMemoryPage
        organizationId={vehicle}
        organizationName="MSC Bergland"
      />,
    );
    expect(container.textContent).toContain('Link nicht verfügbar');
    expect(container.textContent).not.toContain('Meine Fahrzeuge');
    expect(fetchMock.mock.calls.map(([url]) => url)).toEqual([
      '/public/participant-memory/redeem',
    ]);
  });
  it('offers a real retry for transient redeem failures without showing older data', async () => {
    history.replaceState(
      null,
      '',
      '/participant-memory#token=' + 'c'.repeat(43),
    );
    let redeems = 0;
    fetchMock.mockImplementation(async (url) =>
      String(url).endsWith('/redeem')
        ? response({}, ++redeems === 1 ? 503 : 200)
        : response(management),
    );
    await render(
      <ParticipantMemoryPage
        organizationId={vehicle}
        organizationName="MSC Bergland"
      />,
    );
    expect(container.textContent).toContain('Zugang gerade nicht erreichbar');
    expect(fetchMock.mock.calls).toHaveLength(1);
    await click('Erneut versuchen');
    expect(redeems).toBe(2);
    expect(container.textContent).toContain('Meine Fahrzeuge');
  });
  it('removes the bearer from history and never deletes automatically on link opening', async () => {
    history.replaceState(
      null,
      '',
      '/participant-memory/delete#token=' + 'a'.repeat(43),
    );
    fetchMock.mockResolvedValue(response({ deleted: true }));
    await render(
      <ParticipantMemoryPage
        organizationId={vehicle}
        organizationName="MSC Bergland"
      />,
    );
    expect(location.hash).toBe('');
    expect(fetchMock).not.toHaveBeenCalled();
    await click('Löschen und widerrufen');
    expect(fetchMock.mock.calls[0]![0]).toBe(
      '/public/participant-memory/delete',
    );
    expect(container.textContent).toContain('Gespeicherte Angaben gelöscht');
  });
  it('redeems an access link once under StrictMode before showing any remembered data', async () => {
    history.replaceState(
      null,
      '',
      '/participant-memory#token=' + 'a'.repeat(43),
    );
    fetchMock.mockImplementation(async (url) =>
      String(url).endsWith('/redeem')
        ? response({ authenticated: true })
        : String(url).endsWith('/manage')
          ? response(management)
          : response(offer),
    );
    await render(
      <StrictMode>
        <ParticipantMemoryPage
          organizationId={vehicle}
          organizationName="MSC Bergland"
          eventSlug="race"
        />
      </StrictMode>,
    );
    expect(
      fetchMock.mock.calls.filter(([url]) => String(url).endsWith('/redeem')),
    ).toHaveLength(1);
    expect(location.hash).toBe('');
    expect(container.textContent).toContain(
      'Daten von Bergpreis 2026 übernehmen?',
    );
  });
});

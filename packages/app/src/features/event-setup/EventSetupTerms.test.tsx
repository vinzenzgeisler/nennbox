// @vitest-environment jsdom
import { act } from 'react';
import { RegistrationConsentSettings } from '../registration/RegistrationConsentSettings.js';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { adminFetch } from '../../auth.js';
import { EventSetup } from './EventSetup.js';
import type { SetupConsent } from './eventSetupApi.js';

function required<T>(value: T | null | undefined, what: string): T {
  if (value === null || value === undefined) throw new Error(`Missing ${what}`);
  return value;
}

vi.mock('../../auth.js', () => ({ adminFetch: vi.fn() }));
const event = {
  id: 'event-1',
  name: 'Frühlingsfahrt',
  slug: 'fruehlingsfahrt',
  startsOn: '2027-05-01',
  endsOn: '2027-05-02',
  status: 'draft',
};
const eventClass = {
  id: 'class-1',
  name: 'Touring',
  code: 'TOUR',
  vehicleType: 'motorcycle',
  sortOrder: 0,
  maxParticipants: null,
  closed: false,
};
const price = {
  classId: 'class-1',
  baseCents: 12550,
  additionalEntryAdjustmentCents: 0,
  earlyBirdDeadline: null,
  earlyBirdDiscountCents: 0,
};
const german: SetupConsent = {
  key: 'participation',
  version: '1',
  language: 'de',
  text: 'Deutsche Teilnahmebedingungen',
  hash: 'a'.repeat(64),
  required: true,
};
const english: SetupConsent = {
  key: 'participation',
  version: '1',
  language: 'en',
  text: 'English participation terms',
  hash: 'b'.repeat(64),
  required: true,
};
let root: Root;
let container: HTMLDivElement;
function response(data: unknown, status = 200) {
  return Promise.resolve(
    new Response(JSON.stringify(data), {
      status,
      headers: { 'content-type': 'application/json' },
    }),
  );
}
async function exercise(
  existing: SetupConsent[],
  saved: SetupConsent[],
  edit = false,
) {
  let persisted = existing;
  let transitions = 0;
  vi.mocked(adminFetch).mockImplementation(async (input, init) => {
    const url = String(input);
    const method = init?.method ?? 'GET';
    if (url === '/admin/events' && method === 'GET')
      return response([{ ...event, status: 'draft' }]);
    if (url === '/admin/events/event-1' && method === 'GET')
      return response(event);
    if (url === '/admin/events/event-1' && method === 'PATCH')
      return response(event);
    if (url.endsWith('/classes') && method === 'GET')
      return response([eventClass]);
    if (url.endsWith('/classes/class-1') && method === 'PATCH')
      return response(eventClass);
    if (url.endsWith('/pricing') && method === 'GET') return response([price]);
    if (url.endsWith('/consents') && method === 'GET')
      return response({ terms: persisted });
    if (url.endsWith('/consents') && method === 'PUT') {
      persisted = JSON.parse(String(init?.body)).terms;
      return response({ terms: persisted });
    }
    if (url.endsWith('/transitions') && method === 'POST') {
      transitions += 1;
      return persisted.some(
        (term) => term.key === 'participation' && term.text.trim(),
      )
        ? response({ ...event, status: 'open' })
        : response(
            {
              error:
                'Zum Öffnen müssen veröffentlichte Teilnahmebedingungen hinterlegt sein.',
            },
            409,
          );
    }
    throw new Error(`Unexpected request: ${method} ${url}`);
  });
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
  await act(async () => root.render(<EventSetup onCreated={vi.fn()} />));
  const select = required(container.querySelector('select'), 'select');
  await act(async () => {
    select.value = event.id;
    select.dispatchEvent(new Event('change', { bubbles: true }));
  });
  expect(container.querySelector('#event-setup-terms')).toBeNull();
  if (!edit) persisted = saved; // Another editor published after setup loaded.
  if (edit) {
    const editor = document.createElement('div');
    const editorRoot = createRoot(editor);
    try {
      await act(async () =>
        editorRoot.render(<RegistrationConsentSettings eventId="event-1" />),
      );
      const button = (label: string) =>
        required(
          [...editor.querySelectorAll('button')].find(
            (item) => item.textContent === label,
          ),
          label,
        );
      await act(async () => button('Einwilligung entfernen').click());
      await act(async () => button('Einwilligungen speichern').click());
      expect(editor.textContent).toContain('Einwilligungen gespeichert.');
      expect(persisted).toEqual(saved);
    } finally {
      await act(async () => editorRoot.unmount());
    }
  }
  const open = required(
    [
      ...container.querySelectorAll<HTMLButtonElement>('button[type="submit"]'),
    ].find((button) => button.value === 'open'),
    'open button',
  );
  await act(async () => {
    open.click();
    await vi.waitFor(() => expect(transitions).toBe(1));
  });
  expect(
    vi
      .mocked(adminFetch)
      .mock.calls.filter(
        ([url, init]) =>
          String(url).endsWith('/consents') && init?.method === 'PUT',
      ),
  ).toHaveLength(edit ? 1 : 0);
  expect(persisted).toEqual(saved);
  return { transitions, text: container.textContent ?? '' };
}
describe('event setup saved participation terms', () => {
  beforeEach(() => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  });
  afterEach(async () => {
    if (root) await act(async () => root.unmount());
    container?.remove();
    vi.clearAllMocks();
    vi.unstubAllGlobals();
  });
  it('reports server readiness after deleting the last German term in Nennformular', async () => {
    const result = await exercise([german], [], true);
    expect(result.transitions).toBe(1);
    expect(result.text).toContain(
      'Zum Öffnen müssen veröffentlichte Teilnahmebedingungen hinterlegt sein.',
    );
  });
  it('opens with persisted English terms after removing German terms in Nennformular', async () => {
    const result = await exercise([german, english], [english], true);
    expect(result.transitions).toBe(1);
    expect(result.text).toContain(
      'Veranstaltung gespeichert und Nennung geöffnet.',
    );
  });
  it('shows server readiness errors without overwriting externally managed consents', async () => {
    const result = await exercise([german], []);
    expect(result.transitions).toBe(1);
    expect(result.text).toContain(
      'Zum Öffnen müssen veröffentlichte Teilnahmebedingungen hinterlegt sein.',
    );
  });
  it('opens using current persisted consents even if setup loaded an older snapshot', async () => {
    const result = await exercise([german, english], [english]);
    expect(result.transitions).toBe(1);
    expect(result.text).toContain(
      'Veranstaltung gespeichert und Nennung geöffnet.',
    );
  });
});

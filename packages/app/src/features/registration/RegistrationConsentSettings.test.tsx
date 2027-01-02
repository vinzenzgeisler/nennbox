// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, expect, it, vi } from 'vitest';
import { webcrypto } from 'node:crypto';
import { RegistrationConsentSettings } from './RegistrationConsentSettings.js';

const terms = [
  {
    key: 'participation',
    version: 'v3',
    language: 'de',
    text: 'Original',
    hash: 'a'.repeat(64),
    required: true,
  },
  {
    key: 'participation',
    version: 'v2',
    language: 'en',
    text: 'English',
    hash: 'b'.repeat(64),
    required: true,
  },
  {
    key: 'health',
    version: '1',
    language: 'de',
    text: 'Gesundheit',
    hash: 'c'.repeat(64),
    required: false,
  },
];
afterEach(() => vi.unstubAllGlobals());

it('loads and preserves prepared CS/PL texts alongside DE/EN without enabling the public form', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.stubGlobal('crypto', webcrypto);
  const prepared = [
    ...terms,
    ...(['cs', 'pl'] as const).map((language) => ({
      ...terms[0],
      language,
      text: 'Authored ' + language,
    })),
  ];
  const fetch = vi.fn(async (_url: string, init?: RequestInit) => ({
    ok: true,
    json: async () =>
      init?.method === 'PUT'
        ? JSON.parse(String(init.body))
        : { terms: prepared },
  }));
  vi.stubGlobal('fetch', fetch);
  const container = document.createElement('div');
  const root = createRoot(container);
  try {
    await act(async () =>
      root.render(<RegistrationConsentSettings eventId="prepared-109h" />),
    );
    expect(
      [...container.querySelectorAll('select')].map((select) => select.value),
    ).toEqual(['de', 'en', 'de', 'cs', 'pl']);
    expect(container.textContent).toContain(
      'schalten das öffentliche Formular nicht frei',
    );
    await act(async () =>
      [...container.querySelectorAll('button')]
        .find((button) => button.textContent === 'Einwilligungen speichern')!
        .click(),
    );
    const write = fetch.mock.calls.find(([, init]) => init?.method === 'PUT')!;
    expect(JSON.parse(String(write[1]?.body)).terms).toEqual(prepared);
  } finally {
    await act(async () => root.unmount());
  }
});

it('edits terms and optional consents together, versions only changes and preserves other languages', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.stubGlobal('crypto', webcrypto);
  const fetch = vi.fn(async (_url: string, init?: RequestInit) => ({
    ok: true,
    json: async () =>
      init?.method === 'PUT' ? JSON.parse(String(init.body)) : { terms },
  }));
  vi.stubGlobal('fetch', fetch);
  const container = document.createElement('div');
  const root = createRoot(container);
  try {
    await act(async () =>
      root.render(<RegistrationConsentSettings eventId="event" />),
    );
    const text = container.querySelector('textarea')!;
    await act(async () => {
      Object.getOwnPropertyDescriptor(
        HTMLTextAreaElement.prototype,
        'value',
      )!.set!.call(text, 'New terms');
      text.dispatchEvent(new Event('input', { bubbles: true }));
    });
    const save = [...container.querySelectorAll('button')].find(
      (button) => button.textContent === 'Einwilligungen speichern',
    )!;
    await act(async () => {
      save.click();
      await vi.waitFor(() =>
        expect(
          fetch.mock.calls.some(([, init]) => init?.method === 'PUT'),
        ).toBe(true),
      );
    });
    const write = fetch.mock.calls.find(([, init]) => init?.method === 'PUT')!;
    const saved = JSON.parse(String(write[1]?.body)).terms;
    expect(saved).toHaveLength(3);
    expect(saved[0]).toMatchObject({
      text: 'New terms',
      version: 'v4',
      required: true,
    });
    expect(saved[0].hash).toMatch(/^[a-f0-9]{64}$/);
    expect(saved[1]).toEqual(terms[1]);
    expect(saved[2]).toEqual(terms[2]);
    expect(container.textContent).toContain('Einwilligungen gespeichert.');
  } finally {
    act(() => root.unmount());
  }
});

it('blocks saving after load failure', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => ({ ok: false, status: 503, json: async () => ({}) })),
  );
  const container = document.createElement('div');
  const root = createRoot(container);
  try {
    await act(async () =>
      root.render(<RegistrationConsentSettings eventId="event" />),
    );
    expect(container.querySelector('[role="alert"]')?.textContent).toContain(
      'nicht geladen',
    );
    expect(container.querySelector('button')).toBeNull();
  } finally {
    act(() => root.unmount());
  }
});

it('does not replace consent changes published after this editor loaded', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  let reads = 0;
  const fetch = vi.fn(async (url: string, init?: RequestInit) => ({
    ok: url.endsWith('/consents') && init?.method !== 'PUT',
    json: async () => ({
      terms:
        ++reads === 1 ? terms : [...terms, { ...terms[0], key: 'privacy' }],
    }),
  }));
  vi.stubGlobal('fetch', fetch);
  const container = document.createElement('div');
  const root = createRoot(container);
  try {
    await act(async () =>
      root.render(<RegistrationConsentSettings eventId="event" />),
    );
    await act(async () =>
      [...container.querySelectorAll('button')]
        .find((button) => button.textContent === 'Einwilligungen speichern')!
        .click(),
    );
    expect(container.querySelector('[role="alert"]')?.textContent).toContain(
      'zwischenzeitlich geändert',
    );
    expect(fetch.mock.calls.some(([, init]) => init?.method === 'PUT')).toBe(
      false,
    );
  } finally {
    act(() => root.unmount());
  }
});

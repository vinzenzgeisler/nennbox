// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import {
  RuntimeCapabilitiesProvider,
  useRuntimeCapability,
} from './RuntimeCapabilities.js';

const bootstrap = {
  schemaVersion: 1,
  configurationVersion: '1',
  deploymentMode: 'community',
  organization: {
    id: '10000000-0000-4000-8000-000000000001',
    slug: 'demo',
    name: 'Demo',
  },
  branding: {
    logoUrl: null,
    primaryColor: '#174ea6',
    accentColor: '#8a5a00',
    contactEmail: null,
    eventImageUrl: null,
  },
  locale: 'de',
  activeEvent: null,
  capabilities: ['documents.print'],
  legalLinks: [],
};
let root: ReturnType<typeof createRoot>;
let host: HTMLDivElement;
function Probe() {
  return (
    <p>
      {useRuntimeCapability('documents.print') ? 'available' : 'unavailable'}
    </p>
  );
}
beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  host = document.createElement('div');
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  vi.unstubAllGlobals();
});

it('fails closed until bootstrap resolves and shares capabilities without duplicate fetches', async () => {
  let resolve!: (response: Response) => void;
  const fetch = vi.fn(
    () =>
      new Promise<Response>((done) => {
        resolve = done;
      }),
  );
  vi.stubGlobal('fetch', fetch);
  act(() =>
    root.render(
      <RuntimeCapabilitiesProvider>
        <Probe />
        <Probe />
      </RuntimeCapabilitiesProvider>,
    ),
  );
  expect(host.textContent).toBe('unavailableunavailable');
  await act(async () => resolve(new Response(JSON.stringify(bootstrap))));
  expect(host.textContent).toBe('availableavailable');
  expect(fetch).toHaveBeenCalledExactlyOnceWith(
    '/runtime/bootstrap',
    expect.objectContaining({
      credentials: 'same-origin',
      cache: 'no-cache',
      signal: expect.any(AbortSignal),
    }),
  );
});

it.each([
  ['missing storage', { ...bootstrap, capabilities: [] }, 200],
  ['missing canonical origin', { ...bootstrap, capabilities: [] }, 200],
  ['invalid bootstrap', { capabilities: ['documents.print'] }, 200],
  ['failed bootstrap', bootstrap, 503],
] as const)('fails closed for %s', async (_label, payload, status) => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => new Response(JSON.stringify(payload), { status })),
  );
  await act(async () =>
    root.render(
      <RuntimeCapabilitiesProvider>
        <Probe />
      </RuntimeCapabilitiesProvider>,
    ),
  );
  expect(host.textContent).toBe('unavailable');
});

it('aborts bootstrap when the workspace unmounts', () => {
  const fetch = vi.fn(() => new Promise<Response>(() => {}));
  vi.stubGlobal('fetch', fetch);
  act(() =>
    root.render(
      <RuntimeCapabilitiesProvider>
        <Probe />
      </RuntimeCapabilitiesProvider>,
    ),
  );
  const options = fetch.mock.calls[0] as unknown as [string, RequestInit];
  act(() => root.unmount());
  expect(options[1].signal?.aborted).toBe(true);
  root = createRoot(host);
});

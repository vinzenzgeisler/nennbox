import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, vi } from 'vitest';
import type { ParticipantMemoryView } from '@nennbox/contracts';
export const vehicle = '10000000-0000-4000-8000-000000000001';
export const document = '10000000-0000-4000-8000-000000000002';
export const entry = '10000000-0000-4000-8000-000000000003';
export const consent = {
  granted: false,
  grantedAt: null,
  wordingVersion: 'v1',
  terms: {
    de: 'Eigener freiwilliger Zweck, keine Gesundheitsdaten.',
    en: 'Separate optional purpose, no health data.',
  },
};
export const management = { consent, retentionDays: 730, vehicles: [] };
export const offer: ParticipantMemoryView = {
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
export const response = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
let root: Root;
export let container: HTMLDivElement;
export const fetchMock = vi.fn<typeof fetch>();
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
export const button = (label: string) =>
  [...container.querySelectorAll('button')].find(
    (item) => item.textContent?.trim() === label,
  )!;
export const click = async (label: string) =>
  act(async () => button(label).click());
export const render = async (node: React.ReactNode) =>
  act(async () => root.render(node));

// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { beforeEach, afterEach, expect, it, vi } from 'vitest';
import { DriverPortalDocuments } from './DriverPortalDocuments.js';
import { DriverPortalMessages } from './DriverPortalMessages.js';
import type { View } from './driverPortalTypes.js';

let root: Root;
let node: HTMLDivElement;
const view: View = {
  eventName: 'Testfahrt',
  startsOn: '2027-05-01',
  endsOn: '2027-05-02',
  payment: null,
  messages: [],
  entries: [
    {
      id: 'mine',
      driverName: 'Paul Fahrer',
      className: 'M4',
      vehicle: 'Auto',
      status: 'accepted',
      statusCategory: 'accepted',
      statusLabelDe: 'Zugelassen',
      waitlistPosition: null,
      notes: [],
      startNumber: '169',
      documents: [
        {
          key: 'license',
          name: 'Fahrerlizenz',
          required: true,
          status: 'rejected',
          rejectionReason: 'Bitte lesbar hochladen',
          fileName: 'license.pdf',
          uploadedAt: '2026-12-01T10:00:00Z',
        },
      ],
    },
  ],
};
beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => new Response(JSON.stringify({ tickets: [] }))),
  );
  node = document.createElement('div');
  document.body.append(node);
  root = createRoot(node);
});
afterEach(async () => {
  await act(async () => root.unmount());
  node.remove();
  vi.unstubAllGlobals();
});

it('renders only the scoped vehicle photo and omits the image when absent', async () => {
  await act(async () =>
    root.render(
      <DriverPortalDocuments view={view} working={false} upload={vi.fn()} />,
    ),
  );
  expect(node.querySelector('.nb-image-lightbox-trigger')).toBeNull();
  const withPhoto = {
    ...view,
    entries: view.entries.map((entry) => ({
      ...entry,
      vehicleImageUrl: '/own-photo.jpg',
    })),
  };
  await act(async () =>
    root.render(
      <DriverPortalDocuments
        view={withPhoto}
        working={false}
        upload={vi.fn()}
      />,
    ),
  );
  const image = node.querySelector<HTMLImageElement>(
    '.nb-image-lightbox-trigger img',
  );
  expect(image?.getAttribute('src')).toBe('/own-photo.jpg');
  expect(image?.alt).toBe('Auto');
  expect(
    node
      .querySelector('button[aria-haspopup=dialog]')
      ?.getAttribute('aria-label'),
  ).toBe('Auto · Bild vergrößern');
});

it('shows server document status, file and rejection reason and retains a retry after upload failure', async () => {
  const upload = vi.fn(async () => false);
  await act(async () =>
    root.render(
      <DriverPortalDocuments view={view} working={false} upload={upload} />,
    ),
  );
  expect(node.textContent).toContain('license.pdf');
  expect(node.textContent).toContain('Bitte lesbar hochladen');
  expect(
    node.querySelector('.nb-participant-document-status.is-rejected')
      ?.textContent,
  ).toContain('Abgelehnt');
  const input = node.querySelector<HTMLInputElement>('input[type=file]')!;
  const file = new File(['evidence'], 'readable.pdf', {
    type: 'application/pdf',
  });
  Object.defineProperty(input, 'files', { value: [file], configurable: true });
  await act(async () =>
    input.dispatchEvent(new Event('change', { bubbles: true })),
  );
  expect(upload).toHaveBeenCalledWith('mine', 'license', file);
  expect(node.textContent).toContain(
    'Die Unterlage konnte nicht hochgeladen werden',
  );
  expect(node.querySelector('input[type=file]')).not.toBeNull();
});

it.each([
  ['missing', 'Benötigt'],
  ['uploaded', 'Eingegangen'],
  ['rejected', 'Abgelehnt'],
  ['reviewed', 'Geprüft'],
] as const)(
  'uses the public card and status pill for %s',
  async (status, label) => {
    await act(async () =>
      root.render(
        <DriverPortalDocuments
          view={{
            ...view,
            entries: view.entries.map((entry) => ({
              ...entry,
              documents: entry.documents.map((doc) => ({ ...doc, status })),
            })),
          }}
          working={false}
          upload={vi.fn()}
        />,
      ),
    );
    expect(node.querySelector('.nb-participant-document-grid')).not.toBeNull();
    expect(
      node.querySelector('.nb-participant-card-title h2')?.textContent,
    ).toBe('Fahrerlizenz');
    expect(
      node.querySelector('.nb-participant-document-status')?.textContent,
    ).toBe(label);
    expect(node.querySelector('.nb-status')).toBeNull();
  },
);

it.each(['withdrawn', 'rejected', 'archived'])(
  'does not offer document writes for %s',
  async (state) => {
    const upload = vi.fn();
    const locked = {
      ...view,
      ...(state === 'archived'
        ? { eventStatus: 'archived' }
        : {
            entries: view.entries.map((entry) => ({
              ...entry,
              statusCategory: state,
            })),
          }),
    };
    await act(async () =>
      root.render(
        <DriverPortalDocuments view={locked} working={false} upload={upload} />,
      ),
    );
    expect(node.querySelector('input[type=file]')).toBeNull();
    expect(node.textContent).toContain('Bitte lesbar hochladen');
    expect(upload).not.toHaveBeenCalled();
  },
);

it('shows an honest empty documents state', async () => {
  await act(async () =>
    root.render(
      <DriverPortalDocuments
        view={{ ...view, entries: [] }}
        working={false}
        upload={vi.fn()}
      />,
    ),
  );
  expect(node.textContent).toContain('keine Unterlagen verfügbar');
  expect(node.querySelector('input[type=file]')).toBeNull();
});

it('renders only delivered messages as escaped records with their supplied timestamp', async () => {
  const sentAt = '2026-12-01T10:00:00Z';
  await act(async () =>
    root.render(
      <DriverPortalMessages
        view={{
          ...view,
          eventStatus: 'archived',
          messages: [
            {
              subject: '<script>subject</script>',
              body: 'Bitte Lizenz mitbringen.\n<script>alert(1)</script>',
              sentAt,
            },
          ],
        }}
      />,
    ),
  );
  expect(node.querySelector('script')).toBeNull();
  expect(node.textContent).toContain('<script>subject</script>');
  expect(node.querySelector('time')?.dateTime).toBe(sentAt);
  expect(node.querySelectorAll('.nb-participant-record')).toHaveLength(1);
  expect(
    [...node.querySelectorAll('button')].some(
      (button) => button.textContent === 'Neue Frage',
    ),
  ).toBe(false);
});

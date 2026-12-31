// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { defaultWorkflow } from './features/workflow/AdminWorkflow.js';
import { AdminApplication } from './features/shell/AdminApplication.js';

const eventA = '10000000-0000-4000-8000-000000000001';
const eventB = '10000000-0000-4000-8000-000000000002';
const classA = '20000000-0000-4000-8000-000000000001';
const entryA = '30000000-0000-4000-8000-000000000001';
const entryB = '30000000-0000-4000-8000-000000000002';
const invoiceA = '90000000-0000-4000-8000-000000000001';
const invoiceB = '90000000-0000-4000-8000-000000000002';
const orgId = '40000000-0000-4000-8000-000000000001';
const event = (id: string, name: string, slug: string) => ({
  id,
  organizationId: orgId,
  name,
  slug,
  startsOn: '2026-01-01',
  endsOn: '2026-01-02',
  status: 'open',
  registrationOpensAt: null,
  registrationClosesAt: null,
  openedAt: null,
  closedAt: null,
  archivedAt: null,
});
const events = [
  event(eventA, 'Bergpreis', 'bergpreis'),
  event(eventB, 'Testveranstaltung', 'test'),
];
const alex = {
  id: entryA,
  organizationId: orgId,
  eventId: eventA,
  classId: classA,
  registrationGroupId: '50000000-0000-4000-8000-000000000001',
  driverPersonId: '60000000-0000-4000-8000-000000000001',
  vehicleId: '70000000-0000-4000-8000-000000000001',
  verificationStatus: 'verified',
  acceptanceStatus: 'pending',
  availableActions: [
    'acceptance:accepted',
    'acceptance:waitlisted',
    'acceptance:rejected',
    'message',
    'start_number',
  ],
  requestedStartNumber: '42',
  priceSnapshotVersion: null,
  formSnapshotVersion: null,
  priceSnapshot: null,
  createdAt: '2026-01-01T00:00:00.000Z',
  deletedAt: null,
  deletionReason: null,
  adminDetails: {
    driver: {
      name: 'Alex Driver',
      firstName: 'Alex',
      lastName: 'Driver',
      dateOfBirth: null,
      country: null,
      email: 'alex@example.test',
      emailVerified: true,
    },
    vehicle: { make: 'Porsche', model: '911', year: 2020 },
    invoice: {
      id: invoiceA,
      paymentReference: 'RF1',
      currency: 'EUR',
      totalCents: 12000,
      paidCents: 0,
      status: 'open',
    },
    eventClass: { code: 'T', name: 'Touring A' },
    startNumber: '42',
    customAnswers: [],
  },
  statusProjection: {
    dimensions: [
      {
        key: 'entry',
        value: 'pending',
        label: { de: 'Offen', en: 'Pending' },
        meaning: 'new',
        required: true,
        nextAction: {
          key: 'entry:accepted',
          label: { de: 'Zulassen', en: 'Accept' },
        },
      },
    ],
    documents: { complete: 0, total: 0 },
    hints: [],
  },
};
const nextAlex = {
  ...alex,
  id: entryB,
  adminDetails: {
    ...alex.adminDetails,
    driver: { ...alex.adminDetails.driver, name: 'Sam Driver' },
    invoice: { ...alex.adminDetails.invoice, id: invoiceB },
  },
};

let listedEntries: unknown[] = [alex];
let container: HTMLDivElement;
let root: ReturnType<typeof createRoot> | undefined;
let narrow = false;
let previewAvailable = true;
const pending: Record<string, (response: Response) => void> = {};
function deferred(key: string) {
  return new Promise<Response>((resolve) => {
    pending[key] = resolve;
  });
}
async function flush() {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}
function acceptedAlex() {
  return {
    ...alex,
    acceptanceStatus: 'accepted',
    statusProjection: {
      ...alex.statusProjection,
      dimensions: alex.statusProjection.dimensions.map((dimension) =>
        dimension.key === 'entry'
          ? {
              ...dimension,
              value: 'accepted',
              label: { de: 'Zugelassen', en: 'Accepted' },
              meaning: 'done',
              nextAction: null,
            }
          : dimension,
      ),
    },
  };
}
function listFor(eventId: string, items: unknown[]) {
  return Response.json({
    items,
    page: 1,
    pageSize: 25,
    total: items.length,
    totalPages: items.length ? 1 : 0,
  });
}
async function mount(slow: Array<'driver' | 'payment' | 'status'> = []) {
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const url = String(input);
    const method = init?.method ?? 'GET';
    if (url === '/admin/session') return Response.json({ role: 'admin' });
    if (url === '/admin/events') return Response.json(events);
    if (url.endsWith('/registration-workflow'))
      return Response.json({ workflow: defaultWorkflow });
    const counts = /\/admin\/events\/([^/]+)\/entry-counts/.exec(url);
    if (counts)
      return Response.json(
        counts[1] === eventA
          ? { total: 1, statuses: { pending: 1 } }
          : { total: 0, statuses: {} },
      );
    if (url.endsWith('/classes'))
      return Response.json([{ id: classA, name: 'Touring A' }]);
    if (url.startsWith('/admin/entries?'))
      return url.includes(`eventId=${eventA}`)
        ? listFor(eventA, listedEntries)
        : listFor(eventB, []);
    if (url === `/admin/entries/${entryA}/driver` && method === 'PATCH')
      return slow.includes('driver') ? deferred('driver') : Response.json(alex);
    if (url === `/admin/invoices/${invoiceA}/payments`)
      return slow.includes('payment')
        ? deferred('payment')
        : Response.json({ id: 'p' }, { status: 201 });
    if (url === `/admin/entries/${entryA}/transitions`) {
      if (slow.includes('status')) return deferred('status');
      listedEntries = [acceptedAlex()];
      return Response.json(acceptedAlex());
    }
    if (url === `/admin/entries/${entryA}`)
      return Response.json(
        listedEntries.find(
          (entry) => (entry as { id?: string }).id === entryA,
        ) ?? alex,
      );
    if (url === `/admin/entries/${entryB}`) return Response.json(nextAlex);
    if (url.endsWith('/messages')) return Response.json({ items: [] });
    return new Response('{}', { status: 404 });
  });
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  await act(async () => root!.render(<AdminApplication />));
  await flush();
  await flush();
}
async function click(predicate: (button: HTMLButtonElement) => boolean) {
  const button = [
    ...container.querySelectorAll<HTMLButtonElement>('button'),
  ].find(predicate);
  if (!button) throw new Error('button not found');
  await act(async () => button.click());
  await flush();
}
const byText = (text: string) => (button: HTMLButtonElement) =>
  button.textContent?.trim() === text;
async function switchEvent(id: string) {
  const selector = '.nb-app-breadcrumb select';
  const select = container.querySelector<HTMLSelectElement>(selector)!;
  await act(async () => {
    select.value = id;
    select.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await flush();
  await flush();
}
const textOf = () => container.textContent ?? '';
async function openDetailWide() {
  await click(
    (button) => button.getAttribute('aria-label') === 'Nennung öffnen',
  );
  expect(container.querySelector('.nb-entry-page')).not.toBeNull();
}
function expectEmptyEventView() {
  expect(container.querySelector('.nb-entry-page')).toBeNull();
  expect(textOf()).not.toContain('Alex Driver');
  expect(textOf()).toContain('Keine Nennungen für diese Filter.');
  expect(container.querySelector('#admin-page-title')?.textContent).toBe(
    'Nennungen',
  );
  expect(container.querySelector('input[type="search"]')).not.toBeNull();
}

beforeEach(() => {
  localStorage.clear();
  window.history.replaceState(null, '', '/admin?view=entries');
  (
    globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean }
  ).IS_REACT_ACT_ENVIRONMENT = true;
  narrow = false;
  previewAvailable = true;
  listedEntries = [alex];
  window.matchMedia = ((query: string) => ({
    matches: previewAvailable && !narrow && query.includes('1101'),
    media: query,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  })) as unknown as typeof window.matchMedia;
});
afterEach(() => {
  if (root) act(() => root?.unmount());
  container?.remove();
  root = undefined;
  vi.restoreAllMocks();
  for (const key of Object.keys(pending)) delete pending[key];
});

describe('AdminApplication event switch and detail access', () => {
  it.each([false, true])(
    'has exactly one Nennungen heading (compact: %s)',
    async (compact) => {
      window.matchMedia = ((query: string) => ({
        matches: compact
          ? query.includes('pointer: coarse') || query.includes('max-width')
          : query.includes('1101'),
        media: query,
        addEventListener: () => undefined,
        removeEventListener: () => undefined,
      })) as unknown as typeof window.matchMedia;
      await mount();
      const headings = [
        ...container.querySelectorAll('h1,h2,h3,h4,h5,h6,[role="heading"]'),
      ].filter((heading) => heading.textContent?.trim() === 'Nennungen');
      expect(headings).toHaveLength(1);
      expect(headings[0]?.tagName).toBe('H1');
      const region = container.querySelector('.admin-entries')!;
      expect(region.getAttribute('aria-labelledby')).toBe(headings[0]?.id);
      expect(container.querySelector('#admin-entries-title')).toBeNull();
      if (compact)
        await click((button) => button.hasAttribute('data-entry-action'));
      else await openDetailWide();
      expect(
        [...container.querySelectorAll('h1,h2,h3,h4,h5,h6')].filter(
          (heading) => heading.textContent?.trim() === 'Nennungen',
        ),
      ).toHaveLength(1);
    },
  );

  it('opens the detail with a visible pointer action and returns to a complete empty event view', async () => {
    await mount();
    await openDetailWide();
    expect(textOf()).toContain('Alex Driver');
    await switchEvent(eventB);
    expectEmptyEventView();
    // Going back to the first event shows the list again, not the old detail.
    await switchEvent(eventA);
    expect(container.querySelector('.nb-entry-page')).toBeNull();
    expect(textOf()).toContain('Alex Driver');
  });

  for (const action of ['driver', 'payment', 'status'] as const)
    it(`ignores a late ${action} response after the event was switched`, async () => {
      await mount([action]);
      await openDetailWide();
      if (action === 'driver') {
        await click(byText('Bearbeiten'));
        const phone = [...container.querySelectorAll('label')]
          .find((label) => label.textContent?.startsWith('Telefon'))!
          .querySelector('input')!;
        await act(async () => {
          Object.getOwnPropertyDescriptor(
            HTMLInputElement.prototype,
            'value',
          )!.set!.call(phone, '+49 1');
          phone.dispatchEvent(new Event('input', { bubbles: true }));
        });
        await click(byText('Speichern'));
      } else if (action === 'payment') {
        await click(
          (button) =>
            button.textContent === 'Zahlung erfassen' &&
            button.closest('.nb-entry-sidebar-actions') !== null,
        );
        const reason =
          container.querySelector<HTMLTextAreaElement>('dialog textarea')!;
        await act(async () => {
          Object.getOwnPropertyDescriptor(
            HTMLTextAreaElement.prototype,
            'value',
          )!.set!.call(reason, 'Überweisung');
          reason.dispatchEvent(new Event('input', { bubbles: true }));
        });
        await click(
          (button) =>
            button.textContent === 'Zahlung erfassen' &&
            button.closest('dialog') !== null,
        );
      } else {
        await click(byText('Zulassen'));
        const reason =
          container.querySelector<HTMLTextAreaElement>('dialog textarea')!;
        await act(async () => {
          Object.getOwnPropertyDescriptor(
            HTMLTextAreaElement.prototype,
            'value',
          )!.set!.call(reason, 'Geprüft');
          reason.dispatchEvent(new Event('input', { bubbles: true }));
        });
        await click(byText('Status ändern'));
      }
      expect(pending[action]).toBeDefined();
      await switchEvent(eventB);
      expectEmptyEventView();
      await act(async () =>
        pending[action]!(
          action === 'payment'
            ? Response.json({ id: 'p' }, { status: 201 })
            : Response.json(
                action === 'status'
                  ? { ...alex, acceptanceStatus: 'accepted' }
                  : alex,
              ),
        ),
      );
      await flush();
      await flush();
      expectEmptyEventView();
    });

  it('opens details directly from a row on compact screens and keeps event switching available', async () => {
    narrow = true;
    await mount();
    // No preview opens by itself; the list stays the start view.
    expect(container.querySelector('.is-mobile-open')).toBeNull();
    expect(container.querySelector('.nb-preview-panel')).toBeNull();
    expect(textOf()).toContain('Alex Driver');
    expect(container.querySelector('.nb-app-breadcrumb select')).not.toBeNull();
    await click((button) => button.hasAttribute('data-entry-action'));
    expect(container.querySelector('.is-mobile-open')).toBeNull();
    expect(container.querySelector('.nb-entry-page')).not.toBeNull();
    await switchEvent(eventB);
    expectEmptyEventView();
    expect(container.querySelector('.is-mobile-open')).toBeNull();
  });

  it('opens the detail directly from a row below the 1101 px preview threshold', async () => {
    previewAvailable = false;
    await mount();
    await click((button) => button.hasAttribute('data-entry-action'));
    expect(container.querySelector('.nb-entry-page')).not.toBeNull();
  });

  it('carries a successful preview status into the detail record and actions', async () => {
    await mount();
    expect(container.querySelector('.nb-preview-panel')?.textContent).toContain(
      'Offen',
    );
    await click(byText('Zulassen'));
    await flush();
    expect(container.querySelector('.nb-preview-panel')?.textContent).toContain(
      'Zugelassen',
    );
    expect(
      [...container.querySelectorAll('.nb-preview-actions button')].map(
        (button) => button.textContent,
      ),
    ).toEqual(['Unterlagen anfordern']);
    expect(container.querySelector('.nb-preview-hint')).toBeNull();
    await click(
      (button) => button.getAttribute('aria-label') === 'Nennung öffnen',
    );
    const detail = container.querySelector('.nb-entry-page')!;
    expect(detail.textContent).toContain('Zugelassen');
    expect(detail.textContent).not.toContain('Zulassen');
  });

  it('does not offer a destructive workflow category as the preview primary action', async () => {
    listedEntries = [
      {
        ...alex,
        acceptanceStatus: 'accepted',
        statusProjection: {
          ...alex.statusProjection,
          dimensions: alex.statusProjection.dimensions.map((dimension) =>
            dimension.key === 'entry'
              ? {
                  ...dimension,
                  nextAction: {
                    key: 'entry:withdrawn',
                    label: { de: 'Als abgesagt markieren', en: 'Withdraw' },
                  },
                }
              : dimension,
          ),
        },
      },
    ];
    await mount();

    expect(container.querySelector('.nb-preview-hint')).toBeNull();
    expect(
      [...container.querySelectorAll('.nb-preview-actions button')].some(
        (button) => button.textContent?.includes('Als abgesagt markieren'),
      ),
    ).toBe(false);
  });

  it('opens the next open entry after accepting the preview entry', async () => {
    listedEntries = [alex, nextAlex];
    await mount();
    expect(container.querySelector('.nb-preview-panel h2')?.textContent).toBe(
      'Alex Driver',
    );
    await click(byText('Zulassen'));
    await flush();
    expect(container.querySelector('.nb-preview-panel h2')?.textContent).toBe(
      'Sam Driver',
    );
  });

  it('ignores a late preview action after switching events', async () => {
    await mount(['status']);
    await click(byText('Zulassen'));
    expect(pending.status).toBeDefined();
    await switchEvent(eventB);
    await act(async () => pending.status!(Response.json(acceptedAlex())));
    await flush();
    expectEmptyEventView();
  });

  it('opens the preview on its own on a wide screen and opens detail through its header', async () => {
    await mount();
    expect(container.querySelector('.nb-preview-panel h2')?.textContent).toBe(
      'Alex Driver',
    );
    await click(
      (button) => button.getAttribute('aria-label') === 'Nennung öffnen',
    );
    expect(container.querySelector('.nb-entry-page')).not.toBeNull();
    await click(
      (button) =>
        button.textContent?.includes('Nennungen') === true &&
        button.closest('.nb-entry-page-navigation') !== null,
    );
    expect(container.querySelector('.nb-entry-page')).toBeNull();
    await openDetailWide();
  });

  it('closes the preview with Escape, persists collapse, and reopens on a row click', async () => {
    await mount();
    expect(container.querySelector('.has-preview')).not.toBeNull();
    await act(async () =>
      document.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }),
      ),
    );
    expect(container.querySelector('.has-preview')).toBeNull();
    expect(container.querySelector('.nb-workspace-split-preview')).toBeNull();
    expect(localStorage.getItem('nennbox.preview.collapsed')).toBe('true');
    await click((button) => button.hasAttribute('data-entry-action'));
    expect(container.querySelector('.has-preview')).not.toBeNull();
    expect(localStorage.getItem('nennbox.preview.collapsed')).toBe('false');
  });

  it('restores a collapsed preview on a fresh mount without an empty panel', async () => {
    localStorage.setItem('nennbox.preview.collapsed', 'true');
    await mount();
    expect(container.querySelector('.nb-workspace-split-preview')).toBeNull();
    await click((button) => button.hasAttribute('data-entry-action'));
    expect(container.querySelector('.nb-preview-panel')).not.toBeNull();
  });

  it('routes the row start-number action into the existing detail editor', async () => {
    listedEntries = [{ ...alex, availableActions: ['start_number'] }];
    await mount();
    await act(async () =>
      container
        .querySelector<HTMLElement>('.nb-entry-list-row .nb-menu summary')!
        .click(),
    );
    await flush();
    await click(
      (button) => button.textContent?.includes('Startnummer ändern') === true,
    );
    expect(container.querySelector('.nb-entry-page')).not.toBeNull();
    const input = container.querySelector(
      '.nb-entry-properties input[maxlength="16"]',
    );
    expect(input).not.toBeNull();
    expect(document.activeElement).toBe(input);
    expect(container.textContent).toContain('Der Wunsch bleibt erhalten.');
  });

  it('keeps workflow inside event settings instead of permanent desktop or mobile navigation', async () => {
    narrow = true;
    window.matchMedia = ((query: string) => ({
      matches: query.includes('pointer: coarse') || query.includes('max-width'),
      media: query,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    })) as unknown as typeof window.matchMedia;
    await mount();

    expect(
      container.querySelector(
        '.nb-admin-nav-group[aria-label="Tägliche Arbeit"]',
      )?.textContent,
    ).not.toContain('Nennungsablauf');
    const mobile = container.querySelector('.nb-float-nav nav')!;
    const primary = [...mobile.children]
      .filter((child) => child.tagName === 'BUTTON')
      .map((child) => child.getAttribute('aria-label'));
    expect(primary).toHaveLength(4);
    expect(primary.join()).not.toContain('Nennungsablauf');
    expect(container.querySelector('.nb-admin-mobile-more-panel')).toBeNull();
    // #357 replaces the removed sidebar shortcut with the existing mobile profile sheet.
    await click((button) => button.getAttribute('aria-label') === 'Konto');
    await click((button) => button.textContent === 'Einstellungen');
    await click(
      (button) => button.textContent?.startsWith('Eckdaten & Klassen') ?? false,
    );
    expect(
      container.querySelector('a[href="#event-setup-workflow"]')?.textContent,
    ).toBe('Nennungsablauf');
  });

  it('uses the actual next transition label and omits the acceptance hint for other actions', async () => {
    const entryWithOtherTransition = {
      ...alex,
      statusProjection: {
        ...alex.statusProjection,
        dimensions: alex.statusProjection.dimensions.map((dimension) =>
          dimension.key === 'entry'
            ? {
                ...dimension,
                nextAction: {
                  key: 'entry:waitlisted',
                  label: { de: 'Auf Warteliste setzen', en: 'Waitlist' },
                },
              }
            : dimension,
        ),
      },
    };
    listedEntries = [entryWithOtherTransition];
    await mount();

    expect(textOf()).toContain('Auf Warteliste setzen');
    expect(textOf()).not.toContain('Zulassen');
    expect(textOf()).not.toContain('Nach dem Zulassen springt');
    expect(container.querySelector('.nb-preview-hint')).toBeNull();

    await click(byText('Auf Warteliste setzen'));
    const transitionRequest = vi
      .mocked(fetch)
      .mock.calls.find(
        ([url, init]) =>
          String(url) === `/admin/entries/${entryA}/transitions` &&
          init?.method === 'POST',
      );
    expect(JSON.parse(String(transitionRequest?.[1]?.body))).toMatchObject({
      status: 'waitlisted',
    });
  });

  it('labels status document rows by dimension and keeps the status in the chip', async () => {
    listedEntries = [
      {
        ...alex,
        statusProjection: {
          ...alex.statusProjection,
          dimensions: [
            ...alex.statusProjection.dimensions,
            {
              key: 'payment',
              value: 'open',
              label: { de: 'Offen', en: 'Open' },
              meaning: 'missing',
              required: true,
              nextAction: null,
            },
            {
              key: 'waiver',
              value: 'f_pending',
              label: { de: 'F · Ausstehend', en: 'F · Pending' },
              meaning: 'missing',
              required: true,
              nextAction: null,
            },
          ],
        },
      },
    ];
    await mount();

    const documentRows = [
      ...container.querySelectorAll('.nb-document-list li'),
    ].map((row) => row.textContent);
    expect(documentRows).toContain('StartgeldOffen');
    expect(documentRows).toContain('Haftverzicht FahrerF · Ausstehend');
  });
});

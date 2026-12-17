// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { defaultWorkflow } from './features/workflow/AdminWorkflow.js';
import { AdminEntries as AdminEntriesView } from './AdminEntries.js';
import { SessionPermissions } from './features/shell/SessionPermissions.js';
function AdminEntries(props: React.ComponentProps<typeof AdminEntriesView>) {
  return (
    <SessionPermissions.Provider
      value={['entry:write', 'payment:write', 'entry:inspect']}
    >
      <AdminEntriesView {...props} />
    </SessionPermissions.Provider>
  );
}
import { EntrySelectionProvider } from './features/entries/EntrySelectionState.js';

const eventA = '10000000-0000-4000-8000-000000000001';
const eventB = '10000000-0000-4000-8000-000000000002';
const classA = '20000000-0000-4000-8000-000000000001';
const classB = '20000000-0000-4000-8000-000000000002';
const entryA = '30000000-0000-4000-8000-000000000001';
const entryA2 = '30000000-0000-4000-8000-000000000002';
const entryB = '30000000-0000-4000-8000-000000000003';
const orgId = '40000000-0000-4000-8000-000000000001';
const event = (id: string, name: string) => ({
  id,
  organizationId: orgId,
  slug: name.toLowerCase().replaceAll(' ', '-'),
  name,
  startsOn: '2026-06-01',
  endsOn: '2026-06-01',
  status: 'open',
  registrationOpensAt: null,
  registrationClosesAt: null,
  openedAt: null,
  closedAt: null,
  archivedAt: null,
});
const entry = (id: string, eventId: string, classId: string) => ({
  id,
  organizationId: orgId,
  eventId,
  classId,
  registrationGroupId: '50000000-0000-4000-8000-000000000001',
  driverPersonId: '60000000-0000-4000-8000-000000000001',
  vehicleId: '70000000-0000-4000-8000-000000000001',
  verificationStatus: 'unverified',
  acceptanceStatus: 'pending',
  availableActions: [
    'acceptance:accepted',
    'acceptance:confirmed',
    'acceptance:rejected',
    'acceptance:withdrawn',
    'start_number',
    'message',
  ],
  requestedStartNumber: null,
  assignedStartNumber: id === entryA ? '42' : null,
  startNumberStatus: id === entryA ? 'assigned' : 'unassigned',
  priceSnapshotVersion: null,
  formSnapshotVersion: null,
  priceSnapshot: null,
  createdAt: '2026-01-01T00:00:00.000Z',
  deletedAt: null,
  deletionReason: null,
  adminDetails: {
    driver: {
      name: id === entryA ? 'Alex Driver' : 'Casey Driver',
      firstName: id === entryA ? 'Alex' : 'Casey',
      lastName: 'Driver',
      dateOfBirth: '1990-01-01',
      country: 'DE',
      email: 'family@example.test',
      emailVerified: true,
    },
    vehicle: { make: 'Porsche', model: '911', year: 2020 },
    eventClass: { code: 'TOUR', name: 'Touring A' },
    startNumber: id === entryA ? '42' : null,
    customAnswers: [
      {
        key: 'club_name',
        label: 'Verein',
        value: 'MSC Beispielstadt',
        fileDownloadUrl: null,
      },
      {
        key: 'vehicle_photo',
        label: 'Fahrzeugbild',
        value: null,
        fileDownloadUrl: `/admin/events/${eventA}/registration-form-uploads/80000000-0000-4000-8000-000000000001`,
      },
    ],
  },
  statusProjection: {
    dimensions: [
      {
        key: 'entry',
        value: 'pending',
        label: { de: 'Offen', en: 'Pending' },
        meaning: 'new',
        required: true,
        nextAction: { key: 'accept', label: { de: 'Prüfen', en: 'Review' } },
      },
      {
        key: 'payment',
        value: 'open',
        label: { de: 'Offen', en: 'Open' },
        meaning: 'in_progress',
        required: true,
        nextAction: null,
      },
    ],
    documents: { complete: 1, total: 3 },
    hints: [],
  },
});
const itemsA = [entry(entryA, eventA, classA), entry(entryA2, eventA, classA)];
const itemB = entry(entryB, eventB, classB);
let container: HTMLDivElement;
let root: ReturnType<typeof createRoot> | undefined;
let fetchMock: {
  mock: { calls: Array<[unknown, RequestInit | undefined]> };
};

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}
function listResponse(
  items: ReturnType<typeof entry>[],
  page = 1,
  totalPages = 1,
) {
  return Response.json({
    items,
    page,
    pageSize: 25,
    total: items.length,
    totalPages,
  });
}
function eventList() {
  return Response.json([
    event(eventA, 'Spring Rally'),
    event(eventB, 'Summer Rally'),
  ]);
}
function classesFor(id: string) {
  return Response.json([
    { id, name: id === classA ? 'Touring A' : 'Touring B' },
  ]);
}
async function flush() {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}
async function mount(
  fetchImpl: (url: string, init?: RequestInit) => Promise<Response>,
  fallbackWorkflow = true,
) {
  fetchMock = vi
    .spyOn(globalThis, 'fetch')
    .mockImplementation(async (input, init) => {
      const url = String(input);
      if (fallbackWorkflow && url.endsWith('/registration-workflow')) {
        // Legacy list fixtures omit this endpoint; provide an explicit successful workflow.
        const response = await fetchImpl(url, init).catch(() => null);
        return response?.ok
          ? response
          : Response.json({ workflow: defaultWorkflow });
      }
      return fetchImpl(url, init);
    }) as unknown as typeof fetchMock;
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  await act(async () => root!.render(<AdminEntries />));
  await flush();
  return container;
}
async function chooseEvent(id: string) {
  const select = container.querySelector('select[aria-label="Veranstaltung"]')!;
  await act(async () => {
    (select as HTMLSelectElement).value = id;
    select.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await flush();
}
function labeled(label: string, selector: string) {
  const node = [...container.querySelectorAll('label')].find((item) =>
    item.textContent?.trim().startsWith(label),
  );
  return node?.querySelector(selector) as HTMLInputElement | HTMLSelectElement;
}
async function setSelect(label: string, value: string) {
  const select = labeled(label, 'select');
  await act(async () => {
    select.value = value;
    select.dispatchEvent(new Event('change', { bubbles: true }));
  });
}
async function setInput(label: string, value: string) {
  const input = labeled(label, 'input,textarea') as
    HTMLInputElement | HTMLTextAreaElement;
  const prototype =
    input instanceof HTMLTextAreaElement
      ? HTMLTextAreaElement.prototype
      : HTMLInputElement.prototype;
  const setter = Object.getOwnPropertyDescriptor(prototype, 'value')!.set!;
  await act(async () => {
    setter.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new Event('change', { bubbles: true }));
  });
}
async function click(text: string) {
  const button =
    container.querySelector<HTMLButtonElement>(
      `[data-entry-action="${text}"]`,
    ) ??
    [
      ...container.querySelectorAll<HTMLButtonElement>('.admin-actions button'),
    ].find((item) => item.textContent?.includes(text) ?? false) ??
    [...container.querySelectorAll<HTMLButtonElement>('button')].find(
      (item) => item.textContent?.includes(text) ?? false,
    );
  if (!button) throw new Error(`Button not found: ${text}`);
  await act(async () => button.click());
  await flush();
}
async function submitFilters() {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 220));
  });
  await flush();
}

function listCalls() {
  return fetchMock.mock.calls
    .map(([url]) => String(url))
    .filter((url) => url.startsWith('/admin/entries?'));
}
function visibleEntryIds() {
  return [...container.querySelectorAll('tbody [data-entry-action]')].map(
    (button) => button.getAttribute('data-entry-action'),
  );
}
async function openDetail() {
  await act(async () =>
    document.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }),
    ),
  );
  await flush();
  expect(container.querySelector('.admin-detail-view')).not.toBeNull();
}
async function selectDetailTab(label: string) {
  const tab = [
    ...container.querySelectorAll<HTMLButtonElement>(
      '.nb-entry-page-tabs button',
    ),
  ].find((button) => button.textContent?.startsWith(label));
  expect(tab).toBeDefined();
  await act(async () => tab!.click());
  await flush();
  expect(tab!.getAttribute('aria-selected')).toBe('true');
}
async function openDetailMenu() {
  // Actions are directly available in the persistent sidebar after #217.
  expect(container.querySelector('.nb-entry-sidebar-actions')).not.toBeNull();
}
async function closeDetail() {
  await act(async () =>
    container
      .querySelector<HTMLButtonElement>('.nb-entry-page-navigation button')!
      .click(),
  );
  await flush();
  expect(container.querySelector('.admin-detail-view')).toBeNull();
}
function detailEntryId() {
  return container
    .querySelector('.nb-entry-identity h1')
    ?.textContent?.split(' · ')[0]
    ?.trim();
}
/** These fixtures have no inverse transition, so status changes require a reason. */
async function changeStatus(action: string, reason = 'Reviewed') {
  await click(action);
  expect(container.querySelector('dialog textarea')).not.toBeNull();
  await setInput('Begründung', reason);
  await click('Status ändern');
}

beforeEach(() => {
  window.history.replaceState(null, '', '/');
  (
    globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean }
  ).IS_REACT_ACT_ENVIRONMENT = true;
});
afterEach(() => {
  if (root) act(() => root?.unmount());
  container?.remove();
  root = undefined;
  vi.restoreAllMocks();
});

describe('AdminEntries', () => {
  it('loads organization-scoped events and requests server-paginated entries with selected filters', async () => {
    await mount(async (url, init) => {
      if (url === '/admin/events') return eventList();
      if (url.endsWith('/classes')) return classesFor(classA);
      if (url.startsWith('/admin/entries?')) return listResponse(itemsA);
      expect(init?.credentials).toBe('same-origin');
      throw new Error(`Unexpected request ${url}`);
    });
    await chooseEvent(eventA);
    expect(container.textContent).toContain('Spring Rally');
    expect(container.textContent).toContain('Alex Driver');
    expect(listCalls().some((url) => url.includes(`eventId=${eventA}`))).toBe(
      true,
    );
    expect(
      fetchMock.mock.calls.every(
        ([, init]) => init?.credentials === 'same-origin',
      ),
    ).toBe(true);
  });

  it('renders distinct 401 and 403 states without public-data fallback', async () => {
    await mount(async () => new Response('{}', { status: 401 }));
    expect(container.textContent).toContain('Anmeldung erforderlich');
    act(() => root?.unmount());
    root = undefined;
    await mount(async () => new Response('{}', { status: 403 }));
    expect(container.textContent).toContain('Zugriff verweigert');
  });

  it('ignores a slower prior-event list response after switching events', async () => {
    const slowA = deferred<Response>();
    await mount(async (url) => {
      if (url === '/admin/events') return eventList();
      if (url.endsWith(`/events/${eventA}/classes`)) return classesFor(classA);
      if (url.endsWith(`/events/${eventB}/classes`)) return classesFor(classB);
      if (
        url.startsWith('/admin/entries?') &&
        url.includes(`eventId=${eventA}`)
      )
        return slowA.promise;
      if (
        url.startsWith('/admin/entries?') &&
        url.includes(`eventId=${eventB}`)
      )
        return listResponse([itemB]);
      throw new Error(`Unexpected request ${url}`);
    });
    await chooseEvent(eventA);
    await chooseEvent(eventB);
    expect(visibleEntryIds()).toEqual([entryB]);
    await act(async () => slowA.resolve(listResponse(itemsA)));
    await flush();
    expect(visibleEntryIds()).toEqual([entryB]);
  });

  it('ignores a slower response for a superseded filter query', async () => {
    const slowSearch = deferred<Response>();
    let slowSignal: AbortSignal | null | undefined;
    await mount(async (url, init) => {
      if (url === '/admin/events') return eventList();
      if (url.endsWith('/classes')) return classesFor(classA);
      if (url.startsWith('/admin/entries?')) {
        const search = new URL(url, 'http://localhost').searchParams.get(
          'search',
        );
        if (search === 'slow') {
          slowSignal = init?.signal;
          return slowSearch.promise;
        }
        if (search === 'fast') return listResponse([itemsA[1]!]);
        return listResponse(itemsA);
      }
      throw new Error(`Unexpected request ${url}`);
    });
    await chooseEvent(eventA);
    const originalRow = container.querySelector('tbody tr');
    await setInput('Suche', 'slow');
    await submitFilters();
    expect(container.querySelector('tbody tr')).toBe(originalRow);
    expect(visibleEntryIds()).toEqual([entryA, entryA2]);
    await setInput('Suche', 'fast');
    await submitFilters();
    expect(slowSignal?.aborted).toBe(true);
    expect(visibleEntryIds()).toEqual([entryA2]);
    await act(async () => slowSearch.resolve(listResponse([itemsA[0]!])));
    await flush();
    expect(visibleEntryIds()).toEqual([entryA2]);
  });

  it('applies shell filter revisions without remounting filters or refetching event metadata', async () => {
    await mount(async (url) => {
      if (url === '/admin/events') return eventList();
      if (url.endsWith('/classes')) return classesFor(classA);
      if (url.startsWith('/admin/entries?')) return listResponse(itemsA);
      throw new Error(`Unexpected request ${url}`);
    });
    await chooseEvent(eventA);
    await click('Filter');
    const input = labeled('Suche', 'input');
    const metadataCalls = () =>
      fetchMock.mock.calls.filter(
        ([url]) =>
          String(url) === '/admin/events' || String(url).endsWith('/classes'),
      ).length;
    const before = metadataCalls();
    await act(async () =>
      root!.render(
        <AdminEntries
          filterRevision={1}
          initialFilters={{ search: 'revised' }}
        />,
      ),
    );
    await flush();
    expect(labeled('Suche', 'input')).toBe(input);
    expect(input.value).toBe('revised');
    expect(labeled('Klasse', 'select').closest('[hidden]')).toBeNull();
    expect(metadataCalls()).toBe(before);
    expect(listCalls().at(-1)).toContain('search=revised');
  });

  it('ignores delayed details when selection changes and resets class/detail state on event switch', async () => {
    const slowDetail = deferred<Response>();
    await mount(async (url) => {
      if (url === '/admin/events') return eventList();
      if (url.endsWith(`/events/${eventA}/classes`)) return classesFor(classA);
      if (url.endsWith(`/events/${eventB}/classes`)) return classesFor(classB);
      if (
        url.startsWith('/admin/entries?') &&
        url.includes(`eventId=${eventA}`)
      )
        return listResponse(itemsA);
      if (
        url.startsWith('/admin/entries?') &&
        url.includes(`eventId=${eventB}`)
      )
        return listResponse([itemB]);
      if (url === `/admin/entries/${entryA}`) return slowDetail.promise;
      if (url === `/admin/entries/${entryA2}`) return Response.json(itemsA[1]);
      if (url === `/admin/entries/${entryB}`) return Response.json(itemB);
      throw new Error(`Unexpected request ${url}`);
    });
    await chooseEvent(eventA);
    await click(entryA);
    await click(entryA2);
    await openDetail();
    expect(detailEntryId()).toBe('Casey Driver');
    await act(async () => slowDetail.resolve(Response.json(itemsA[0])));
    await flush();
    expect(detailEntryId()).toBe('Casey Driver');
    await closeDetail();
    await setSelect('Klasse', classA);
    await submitFilters();
    expect(listCalls().at(-1)).toContain(`classId=${classA}`);
    await chooseEvent(eventB);
    expect((labeled('Klasse', 'select') as HTMLSelectElement).value).toBe('');
    expect(detailEntryId()).toBeUndefined();
    expect(container.querySelector('.admin-detail-view textarea')).toBeNull();
    await flush();
    expect(listCalls().at(-1)).toContain(`eventId=${eventB}`);
    expect(listCalls().at(-1)).not.toContain('classId=');
  });

  it('does not let an in-flight transition restore a prior event detail or list', async () => {
    const slowTransition = deferred<Response>();
    await mount(async (url, init) => {
      if (url === '/admin/events') return eventList();
      if (url.endsWith(`/events/${eventA}/classes`)) return classesFor(classA);
      if (url.endsWith(`/events/${eventB}/classes`)) return classesFor(classB);
      if (
        url.startsWith('/admin/entries?') &&
        url.includes(`eventId=${eventA}`)
      )
        return listResponse(itemsA);
      if (
        url.startsWith('/admin/entries?') &&
        url.includes(`eventId=${eventB}`)
      )
        return listResponse([itemB]);
      if (url === `/admin/entries/${entryA}`) return Response.json(itemsA[0]);
      if (
        url === `/admin/entries/${entryA}/transitions` &&
        init?.method === 'POST'
      )
        return slowTransition.promise;
      throw new Error(`Unexpected request ${url}`);
    });
    await chooseEvent(eventA);
    await click(entryA);
    await openDetail();
    await changeStatus('Zulassen');
    await chooseEvent(eventB);
    expect(visibleEntryIds()).toEqual([entryB]);
    await act(async () =>
      slowTransition.resolve(
        Response.json({ ...itemsA[0], acceptanceStatus: 'accepted' }),
      ),
    );
    await flush();
    expect(visibleEntryIds()).toEqual([entryB]);
    expect(detailEntryId()).toBeUndefined();
  });

  it('does not let a transition overwrite a different entry selected before it resolves', async () => {
    const slowTransition = deferred<Response>();
    await mount(async (url, init) => {
      if (url === '/admin/events') return eventList();
      if (url.endsWith(`/events/${eventA}/classes`)) return classesFor(classA);
      if (url.startsWith('/admin/entries?')) return listResponse(itemsA);
      if (url === `/admin/entries/${entryA}`) return Response.json(itemsA[0]);
      if (url === `/admin/entries/${entryA2}`) return Response.json(itemsA[1]);
      if (
        url === `/admin/entries/${entryA}/transitions` &&
        init?.method === 'POST'
      )
        return slowTransition.promise;
      throw new Error(`Unexpected request ${url}`);
    });
    await chooseEvent(eventA);
    await click(entryA);
    await openDetail();
    await changeStatus('Zulassen');
    await closeDetail();
    await click(entryA2);
    await openDetail();
    expect(detailEntryId()).toBe('Casey Driver');
    await act(async () =>
      slowTransition.resolve(
        Response.json({ ...itemsA[0]!, acceptanceStatus: 'accepted' }),
      ),
    );
    await flush();
    expect(detailEntryId()).toBe('Casey Driver');
  });

  it('refreshes after a pending transition using the latest applied query and page', async () => {
    const slowTransition = deferred<Response>();
    await mount(async (url, init) => {
      if (url === '/admin/events') return eventList();
      if (url.endsWith(`/events/${eventA}/classes`)) return classesFor(classA);
      if (url.startsWith('/admin/entries?')) {
        const params = new URL(url, 'http://localhost').searchParams;
        return listResponse(itemsA, Number(params.get('page')), 2);
      }
      if (url === `/admin/entries/${entryA}`) return Response.json(itemsA[0]);
      if (
        url === `/admin/entries/${entryA}/transitions` &&
        init?.method === 'POST'
      )
        return slowTransition.promise;
      throw new Error(`Unexpected request ${url}`);
    });
    await chooseEvent(eventA);
    await click(entryA);
    await openDetail();
    await changeStatus('Zulassen');
    await closeDetail();
    await setSelect('Klasse', classA);
    await submitFilters();
    await click('Weiter');
    expect(listCalls().at(-1)).toContain('page=2');
    expect(listCalls().at(-1)).toContain(`classId=${classA}`);
    const callsBeforeTransitionResolves = listCalls().length;

    await act(async () =>
      slowTransition.resolve(
        Response.json({ ...itemsA[0]!, acceptanceStatus: 'accepted' }),
      ),
    );
    await flush();

    const refreshes = listCalls().slice(callsBeforeTransitionResolves);
    expect(refreshes).toHaveLength(1);
    expect(refreshes[0]).toContain('page=2');
    expect(refreshes[0]).toContain(`classId=${classA}`);
  });

  it('renders entry details instead of IDs and one working row menu', async () => {
    await mount(async (url) => {
      if (url === '/admin/events') return eventList();
      if (url.endsWith('/classes')) return classesFor(classA);
      if (url.startsWith('/admin/entries?')) return listResponse(itemsA);
      return new Response('{}', { status: 404 });
    });
    await chooseEvent(eventA);
    const firstRow = container.querySelector('tbody tr')!;
    expect(firstRow.textContent).toContain('Alex Driver');
    expect(firstRow.textContent).toContain('Porsche 911');
    expect(firstRow.textContent).toContain('Touring A');
    expect(firstRow.textContent).toContain('Nr. 42');
    expect(firstRow.textContent).not.toContain(entryA);
    expect(firstRow.querySelectorAll('.nb-entry-list-open')).toHaveLength(1);
    expect(
      firstRow.querySelector('.nb-menu summary')?.getAttribute('aria-label'),
    ).toBe('Weitere Aktionen für Alex Driver');
    expect(
      firstRow.querySelectorAll('.nb-menu [role=menuitem]').length,
    ).toBeGreaterThan(0);
    expect(firstRow.querySelector('.nb-entry-list-image-empty')).not.toBeNull();
  });

  it('shows selected count and opens or closes detail with Enter and Escape', async () => {
    await mount(async (url) => {
      if (url === '/admin/events') return eventList();
      if (url.endsWith('/classes')) return classesFor(classA);
      if (url.startsWith('/admin/entries?')) return listResponse(itemsA);
      if (url === `/admin/entries/${entryA}`) return Response.json(itemsA[0]);
      return new Response('{}', { status: 404 });
    });
    await chooseEvent(eventA);
    const checkbox = container.querySelector(
      'tbody input[type="checkbox"]',
    ) as HTMLInputElement;
    await act(async () => {
      checkbox.click();
    });
    expect(container.querySelector('.nb-selection')?.textContent).toContain(
      '1 von 2',
    );
    const action = container.querySelector(
      `[data-entry-action="${entryA}"]`,
    ) as HTMLButtonElement;
    await act(async () => action.click());
    await flush();
    await act(async () => action.focus());
    await act(async () =>
      action.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }),
      ),
    );
    await flush();
    expect(container.querySelector('.admin-detail-view')).not.toBeNull();
    expect(
      container.querySelector('.admin-detail-view')?.textContent,
    ).toContain('MSC Beispielstadt');
    await selectDetailTab('Unterlagen');
    const download = container.querySelector(
      '.admin-detail-view a[href*="registration-form-uploads"]',
    ) as HTMLAnchorElement | null;
    expect(download?.textContent).toBe('Datei herunterladen');
    expect(download?.getAttribute('href')).toContain(eventA);
    expect(
      container.querySelector('.admin-detail-view')?.textContent,
    ).not.toContain('uploadToken');
    expect(
      container.querySelector('.admin-detail-view')?.getAttribute('aria-label'),
    ).toBe('Nennung im Detail');
    await act(async () =>
      document.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }),
      ),
    );
    expect(container.querySelector('.admin-detail-view')).toBeNull();
  });

  it('uses the configured accepted status key for bulk acceptance', async () => {
    vi.spyOn(window, 'prompt').mockReturnValue('Reviewed');
    const transitionBodies: Array<{ status: string }> = [];
    await mount(async (url, init) => {
      if (url === '/admin/events') return eventList();
      if (url.endsWith('/classes')) return classesFor(classA);
      if (url.startsWith('/admin/entries?')) return listResponse(itemsA);
      if (url.endsWith('/registration-workflow'))
        return Response.json({
          workflow: {
            statuses: [
              {
                key: 'confirmed',
                labels: { de: 'Bestätigt', en: 'Confirmed' },
                color: '#15803d',
                category: 'accepted',
              },
            ],
            transitions: [
              { from: 'pending', to: 'confirmed', reasonRequired: true },
            ],
          },
        });
      if (url.endsWith('/transitions') && init?.method === 'POST') {
        transitionBodies.push(
          JSON.parse(String(init.body)) as { status: string },
        );
        return Response.json(itemsA[0]);
      }
      return new Response('{}', { status: 404 });
    });
    await chooseEvent(eventA);
    const checkbox = container.querySelector(
      'tbody input[type="checkbox"]',
    ) as HTMLInputElement;
    await act(async () => checkbox.click());
    await flush();
    const accept = [...container.querySelectorAll('.nb-selection button')].find(
      (button) => button.textContent?.includes('Zulassen'),
    ) as HTMLButtonElement;
    expect(accept.disabled).toBe(false);
    await act(async () => accept.click());
    await flush();
    expect(transitionBodies).toHaveLength(1);
    expect(transitionBodies[0]?.status).toBe('confirmed');
  });

  it('keeps the changed entry open after acceptance using the configured accepted key', async () => {
    vi.spyOn(window, 'prompt').mockReturnValue('Reviewed');
    const second = entry(entryA2, eventA, classA);
    const updatedFirst = { ...itemsA[0]!, acceptanceStatus: 'confirmed' };
    await mount(async (url, init) => {
      if (url === '/admin/events') return eventList();
      if (url.endsWith('/classes')) return classesFor(classA);
      if (url.startsWith('/admin/entries?')) return listResponse(itemsA);
      if (url.endsWith('/registration-workflow'))
        return Response.json({
          workflow: {
            statuses: [
              {
                key: 'pending',
                labels: { de: 'Offen', en: 'Pending' },
                color: '#777',
                category: 'pending',
              },
              {
                key: 'confirmed',
                labels: { de: 'Bestätigt', en: 'Confirmed' },
                color: '#070',
                category: 'accepted',
              },
            ],
            transitions: [
              { from: 'pending', to: 'confirmed', reasonRequired: true },
            ],
          },
        });
      if (url === `/admin/entries/${entryA}`) return Response.json(itemsA[0]);
      if (url === `/admin/entries/${entryA2}`) return Response.json(second);
      if (
        url === `/admin/entries/${entryA}/transitions` &&
        init?.method === 'POST'
      )
        return Response.json(updatedFirst);
      return new Response('{}', { status: 404 });
    });
    await chooseEvent(eventA);
    await click(entryA);
    await openDetail();
    await changeStatus('Zulassen');
    // The detail stays on the changed entry so its history can be checked.
    expect(detailEntryId()).toBe('Alex Driver');
    expect(second.id).toBe(entryA2);
  });

  it('keeps the accepted entry selected when no next pending entry exists', async () => {
    vi.spyOn(window, 'prompt').mockReturnValue('Reviewed');
    const onlyEntry = [itemsA[0]!];
    await mount(async (url, init) => {
      if (url === '/admin/events') return eventList();
      if (url.endsWith('/classes')) return classesFor(classA);
      if (url.startsWith('/admin/entries?')) return listResponse(onlyEntry);
      if (url.endsWith('/registration-workflow'))
        return Response.json({
          workflow: {
            statuses: [
              {
                key: 'pending',
                labels: { de: 'Offen', en: 'Pending' },
                color: '#777',
                category: 'pending',
              },
              {
                key: 'confirmed',
                labels: { de: 'Bestätigt', en: 'Confirmed' },
                color: '#070',
                category: 'accepted',
              },
            ],
            transitions: [
              { from: 'pending', to: 'confirmed', reasonRequired: true },
            ],
          },
        });
      if (url === `/admin/entries/${entryA}`)
        return Response.json(onlyEntry[0]);
      if (
        url === `/admin/entries/${entryA}/transitions` &&
        init?.method === 'POST'
      )
        return Response.json({
          ...onlyEntry[0],
          acceptanceStatus: 'confirmed',
        });
      return new Response('{}', { status: 404 });
    });
    await chooseEvent(eventA);
    await click(entryA);
    await openDetail();
    await changeStatus('Zulassen');
    expect(detailEntryId()).toBe('Alex Driver');
  });

  it('clears bulk selection when changing pages, filters, and events', async () => {
    await mount(async (url) => {
      if (url === '/admin/events') return eventList();
      if (url.endsWith('/classes')) return classesFor(classA);
      if (url.startsWith('/admin/entries?')) {
        const params = new URL(url, 'http://localhost').searchParams;
        return listResponse(
          params.get('eventId') === eventB ? [itemB] : itemsA,
          Number(params.get('page')),
          2,
        );
      }
      return new Response('{}', { status: 404 });
    });
    await chooseEvent(eventA);
    const selectFirst = async () => {
      const checkbox = container.querySelector(
        'tbody input[type="checkbox"]',
      ) as HTMLInputElement;
      await act(async () => checkbox.click());
      await flush();
    };
    await selectFirst();
    expect(container.querySelector('.nb-selection')?.textContent).toContain(
      '1 von',
    );
    await setInput('Suche', 'Alex');
    await submitFilters();
    expect(container.querySelector('.nb-selection')).toBeNull();
    await selectFirst();
    await click('Weiter');
    expect(container.querySelector('.nb-selection')).toBeNull();
    await selectFirst();
    await chooseEvent(eventB);
    expect(container.querySelector('.nb-selection')).toBeNull();
    expect(
      (
        container.querySelector(
          'tbody input[type="checkbox"]',
        ) as HTMLInputElement
      ).checked,
    ).toBe(false);
  });

  it('shows only currently possible actions in the detail panel', async () => {
    await mount(async (url) => {
      if (url === '/admin/events') return eventList();
      if (url.endsWith('/classes')) return classesFor(classA);
      if (url.startsWith('/admin/entries?')) return listResponse(itemsA);
      if (url === `/admin/entries/${entryA}`)
        return Response.json({ ...itemsA[0], verificationStatus: 'verified' });
      if (url.endsWith('/registration-workflow'))
        return Response.json({
          workflow: {
            statuses: [
              {
                key: 'accepted',
                labels: { de: 'Angenommen', en: 'Accepted' },
                color: '#15803d',
                category: 'accepted',
              },
            ],
            transitions: [
              { from: 'pending', to: 'accepted', reasonRequired: true },
            ],
          },
        });
      return new Response('{}', { status: 404 });
    });
    await chooseEvent(eventA);
    await act(async () =>
      (
        container.querySelector(
          `[data-entry-action="${entryA}"]`,
        ) as HTMLButtonElement
      ).click(),
    );
    await flush();
    await openDetail();
    const actions = [
      ...container.querySelectorAll<HTMLButtonElement>(
        '.nb-entry-header-actions > button',
      ),
    ];
    expect(actions).toHaveLength(1);
    expect(actions[0]?.textContent).toContain('Zulassen');
    await openDetailMenu();
    expect(
      [...container.querySelectorAll('.nb-entry-sidebar-actions button')].some(
        (button) => button.textContent?.includes('E-Mail verifizieren'),
      ),
    ).toBe(false);
    expect(
      [...container.querySelectorAll('.nb-entry-status-options button')].map(
        (button) => button.textContent,
      ),
    ).toEqual(['Angenommen']);
  });

  it('applies search immediately and resets to page one for filters and sorting', async () => {
    await mount(async (url) => {
      if (url === '/admin/events') return eventList();
      if (url.endsWith('/classes')) return classesFor(classA);
      if (url.startsWith('/admin/entries?')) {
        const params = new URL(url, 'http://localhost').searchParams;
        return listResponse(itemsA, Number(params.get('page')), 2);
      }
      throw new Error(`Unexpected request ${url}`);
    });
    await chooseEvent(eventA);
    await click('Weiter');
    expect(listCalls().at(-1)).toContain('page=2');
    const callsBeforeTyping = listCalls().length;
    await setInput('Suche', 'driver one');
    expect(listCalls()).toHaveLength(callsBeforeTyping);
    await setSelect('Sort', 'requestedStartNumber');
    expect(listCalls().at(-1)).toContain('page=1');
    expect(listCalls().at(-1)).toContain('sort=requestedStartNumber');
    expect(listCalls().at(-1)).not.toContain('search=');
    await submitFilters();
    expect(listCalls().at(-1)).toContain('page=1');
    expect(listCalls().at(-1)).toContain('search=driver');
    await click('Weiter');
    expect(listCalls().at(-1)).toContain('page=2');
    await setSelect('Sort', 'createdAt');
    expect(listCalls().at(-1)).toContain('page=1');
    expect(listCalls().at(-1)).toContain('sort=createdAt');
  });

  it('edits driver data and records a payment from the detail, refreshing the entry', async () => {
    const invoice = {
      id: '90000000-0000-4000-8000-000000000001',
      paymentReference: 'RF1',
      currency: 'EUR',
      totalCents: 12000,
      paidCents: 0,
      status: 'open',
    };
    const withInvoice = {
      ...itemsA[0]!,
      adminDetails: { ...itemsA[0]!.adminDetails, invoice },
    };
    const bodies: Record<string, unknown> = {};
    await mount(async (url, init) => {
      if (url === '/admin/events') return eventList();
      if (url.endsWith('/classes')) return classesFor(classA);
      if (url.startsWith('/admin/entries?')) return listResponse(itemsA);
      if (
        url === `/admin/entries/${entryA}/driver` &&
        init?.method === 'PATCH'
      ) {
        bodies.driver = JSON.parse(String(init.body));
        return Response.json({
          ...withInvoice,
          adminDetails: {
            ...withInvoice.adminDetails,
            driver: { ...withInvoice.adminDetails.driver, phone: '+49 1' },
          },
        });
      }
      if (url === `/admin/invoices/${invoice.id}/payments`) {
        bodies.payment = JSON.parse(String(init?.body));
        return Response.json({ id: 'p1' }, { status: 201 });
      }
      if (url === `/admin/entries/${entryA}`)
        return Response.json(
          bodies.payment
            ? {
                ...withInvoice,
                adminDetails: {
                  ...withInvoice.adminDetails,
                  invoice: {
                    ...invoice,
                    paidCents: 5000,
                    status: 'partially_paid',
                  },
                },
              }
            : withInvoice,
        );
      if (url === `/admin/entries/${entryA}/messages`)
        return Response.json({ items: [] });
      return new Response('{}', { status: 404 });
    });
    await chooseEvent(eventA);
    await click(entryA);
    await openDetail();
    expect(container.textContent).toContain('nicht angegeben');
    await click('Bearbeiten');
    await setInput('Telefon', ' +49 1 ');
    await click('Speichern');
    expect(bodies.driver).toEqual({ phone: '+49 1' });
    expect(container.textContent).toContain('+49 1');
    await selectDetailTab('Unterlagen');
    await click('Zahlung erfassen');
    await setInput('Betrag', '50,00');
    await setInput('Begründung', 'Überweisung');
    const confirm = [
      ...container.querySelectorAll<HTMLButtonElement>('dialog button'),
    ].find((button) => button.textContent === 'Zahlung erfassen')!;
    await act(async () => confirm.click());
    await flush();
    expect(bodies.payment).toEqual({
      amountCents: 5000,
      reason: 'Überweisung',
    });
    await openDetailMenu();
    expect(
      container.querySelector('.nb-entry-sidebar-actions')?.textContent,
    ).toContain('Zahlung erfassen');
  });

  it('keeps multi-part names intact when only the phone number changes', async () => {
    const hans = {
      ...itemsA[0]!,
      adminDetails: {
        ...itemsA[0]!.adminDetails,
        driver: {
          ...itemsA[0]!.adminDetails.driver,
          name: 'Hans Peter von Berg',
          firstName: 'Hans Peter',
          lastName: 'von Berg',
        },
      },
    };
    let body: unknown;
    await mount(async (url, init) => {
      if (url === '/admin/events') return eventList();
      if (url.endsWith('/classes')) return classesFor(classA);
      if (url.startsWith('/admin/entries?')) return listResponse([hans]);
      if (url === `/admin/entries/${entryA}/driver`) {
        body = JSON.parse(String(init?.body));
        return Response.json(hans);
      }
      if (url === `/admin/entries/${entryA}`) return Response.json(hans);
      if (url.endsWith('/messages')) return Response.json({ items: [] });
      return new Response('{}', { status: 404 });
    });
    await chooseEvent(eventA);
    await click(entryA);
    await openDetail();
    await click('Bearbeiten');
    expect((labeled('Vorname', 'input') as HTMLInputElement).value).toBe(
      'Hans Peter',
    );
    expect((labeled('Nachname', 'input') as HTMLInputElement).value).toBe(
      'von Berg',
    );
    await setInput('Telefon', '+49 5');
    await click('Speichern');
    expect(body).toEqual({ phone: '+49 5' });
  });

  it('shows a rejected or failed status change inside the open dialog', async () => {
    let status = 403;
    await mount(async (url, init) => {
      if (url === '/admin/events') return eventList();
      if (url.endsWith('/classes')) return classesFor(classA);
      if (url.startsWith('/admin/entries?')) return listResponse(itemsA);
      if (url === `/admin/entries/${entryA}`) return Response.json(itemsA[0]);
      if (url.endsWith('/messages')) return Response.json({ items: [] });
      if (
        url === `/admin/entries/${entryA}/transitions` &&
        init?.method === 'POST'
      )
        return new Response('{}', { status });
      return new Response('{}', { status: 404 });
    });
    await chooseEvent(eventA);
    await click(entryA);
    await openDetail();
    await changeStatus('Zulassen');
    const alerts = () =>
      [...container.querySelectorAll('[role="alert"]')].map((node) => ({
        text: node.textContent,
        inDialog: node.closest('dialog') !== null,
      }));
    expect(alerts()).toEqual([
      {
        text: 'Du darfst den Status dieser Nennung nicht ändern.',
        inDialog: true,
      },
    ]);
    // A second attempt replaces the message instead of stacking another one behind the dialog.
    status = 500;
    await click('Status ändern');
    expect(alerts()).toEqual([
      { text: 'Die Statusänderung wurde abgelehnt.', inDialog: true },
    ]);
  });

  it('drops a late edit response after the detail was left for another entry', async () => {
    const slowSave = deferred<Response>();
    await mount(async (url, init) => {
      if (url === '/admin/events') return eventList();
      if (url.endsWith('/classes')) return classesFor(classA);
      if (url.startsWith('/admin/entries?')) return listResponse(itemsA);
      if (url === `/admin/entries/${entryA}/driver` && init?.method === 'PATCH')
        return slowSave.promise;
      if (url === `/admin/entries/${entryA}`) return Response.json(itemsA[0]);
      if (url === `/admin/entries/${entryA2}`) return Response.json(itemsA[1]);
      if (url.endsWith('/messages')) return Response.json({ items: [] });
      return new Response('{}', { status: 404 });
    });
    await chooseEvent(eventA);
    await click(entryA);
    await openDetail();
    await click('Bearbeiten');
    await setInput('Telefon', '+49 9');
    await click('Speichern');
    await closeDetail();
    await click(entryA2);
    await openDetail();
    expect(detailEntryId()).toBe('Casey Driver');
    await act(async () => slowSave.resolve(Response.json(itemsA[0])));
    await flush();
    expect(detailEntryId()).toBe('Casey Driver');
  });

  it('locks identity fields of a shared person, explains the scope and reports a 409', async () => {
    const shared = {
      ...itemsA[0]!,
      adminDetails: {
        ...itemsA[0]!.adminDetails,
        driver: {
          ...itemsA[0]!.adminDetails.driver,
          identityShared: true,
          registrationEntryCount: 2,
        },
      },
    };
    let calls = 0;
    await mount(async (url) => {
      if (url === '/admin/events') return eventList();
      if (url.endsWith('/classes')) return classesFor(classA);
      if (url.startsWith('/admin/entries?')) return listResponse(itemsA);
      if (url === `/admin/entries/${entryA}/driver`) {
        calls += 1;
        return new Response('{}', { status: 409 });
      }
      if (url === `/admin/entries/${entryA}`) return Response.json(shared);
      if (url.endsWith('/messages'))
        return Response.json({
          items: [
            {
              id: '55555555-5555-4555-8555-555555555555',
              status: 'sent',
              subject: 'Nennung eingegangen',
              templateKey: 'entry-received',
              recipient: 'family@example.test',
              createdAt: '2026-01-01T00:00:00.000Z',
              sentAt: '2026-01-01T00:00:05.000Z',
            },
          ],
        });
      return new Response('{}', { status: 404 });
    });
    await chooseEvent(eventA);
    await click(entryA);
    await openDetail();
    await selectDetailTab('Nachrichten');
    // A sent mail is not a delivery receipt.
    expect(container.textContent).toContain('Gesendet');
    expect(container.textContent).not.toContain('Zugestellt');
    await selectDetailTab('Übersicht');
    await click('Bearbeiten');
    for (const label of ['Vorname', 'Nachname', 'Geburtsdatum', 'Land'])
      expect(
        (labeled(label, 'input,select') as HTMLInputElement | HTMLSelectElement)
          .disabled,
      ).toBe(true);
    expect((labeled('Telefon', 'input') as HTMLInputElement).disabled).toBe(
      false,
    );
    expect(container.textContent).toContain(
      'gelten auch für ihre Nennungen in anderen Veranstaltungen',
    );
    expect(container.textContent).toContain('alle 2 Nennungen darin');
    await setInput('Telefon', '+49 3');
    await click('Speichern');
    expect(calls).toBe(1);
    expect(container.querySelector('[role="alert"]')?.textContent).toContain(
      'Sie lassen sich hier nicht ändern',
    );
  });

  it('shows the recorded consents with their wording and the class-derived vehicle type', async () => {
    const withEvidence = {
      ...itemsA[0]!,
      adminDetails: {
        ...itemsA[0]!.adminDetails,
        eventClass: { code: 'M', name: 'Klasse M', vehicleType: 'motorcycle' },
        consents: [
          {
            key: 'participation',
            version: '1',
            language: 'de',
            acceptedAt: '2026-09-02T16:12:00.000Z',
            text: 'Ich akzeptiere die Teilnahmebedingungen.',
            required: true,
          },
          {
            key: 'photos',
            version: '2',
            language: 'de',
            acceptedAt: '2026-09-02T16:12:00.000Z',
            text: null,
            required: false,
          },
        ],
      },
    };
    let current: typeof withEvidence = withEvidence;
    await mount(async (url) => {
      if (url === '/admin/events') return eventList();
      if (url.endsWith('/classes')) return classesFor(classA);
      if (url.startsWith('/admin/entries?')) return listResponse(itemsA);
      if (url === `/admin/entries/${entryA}`) return Response.json(current);
      if (url.endsWith('/messages')) return Response.json({ items: [] });
      return new Response('{}', { status: 404 });
    });
    await chooseEvent(eventA);
    await click(entryA);
    await openDetail();
    expect(container.textContent).toContain('Motorrad');
    await selectDetailTab('Unterlagen');
    const text = container.textContent ?? '';
    expect(text).toContain('Einwilligungen');
    expect(text).toContain('participation');
    expect(text).toContain('Version 1 · Deutsch · Erforderlich');
    expect(text).toContain('Ich akzeptiere die Teilnahmebedingungen.');
    expect(text).toContain('nicht mehr hinterlegt');
    // Without stored evidence the detail says so instead of implying consent.
    current = {
      ...withEvidence,
      adminDetails: { ...withEvidence.adminDetails, consents: [] },
    };
    await closeDetail();
    await click(entryA);
    await openDetail();
    await selectDetailTab('Unterlagen');
    expect(container.textContent).toContain(
      'kein Einwilligungsnachweis gespeichert',
    );
  });
});

it('retains actual list selection per event across view remounts along with URL filters', async () => {
  await mount(async (url) => {
    if (url === '/admin/events') return eventList();
    if (url.endsWith('/classes')) return classesFor(classA);
    if (url.startsWith('/admin/entries?')) return listResponse(itemsA, 2, 3);
    return new Response('{}', { status: 404 });
  });
  window.history.replaceState(
    {},
    '',
    `/?eventId=${eventA}&page=2&paymentStatus=partially_paid&sort=requestedStartNumber&direction=asc`,
  );
  const renderView = async (eventId: string | null) => {
    await act(async () =>
      root!.render(
        <EntrySelectionProvider>
          {eventId ? <AdminEntries eventId={eventId} /> : <p>Andere Ansicht</p>}
        </EntrySelectionProvider>,
      ),
    );
    await flush();
  };
  await renderView(null);
  await renderView(eventA);
  const checkbox = () =>
    container.querySelector<HTMLInputElement>('tbody input[type="checkbox"]')!;
  await act(async () => checkbox().click());
  expect(checkbox().checked).toBe(true);
  await renderView(null);
  await renderView(eventA);
  expect(checkbox().checked).toBe(true);
  expect(container.textContent).toContain('1 von 2 ausgewählt');
  expect(container.textContent).toContain('Zahlung: Teilweise bezahlt');
  expect(window.location.search).toContain('page=2');
  expect(window.location.search).toContain('sort=requestedStartNumber');
  await renderView(eventB);
  expect(checkbox().checked).toBe(false);
  await renderView(eventA);
  expect(checkbox().checked).toBe(true);
});

it('wires workflow failures and both retry actions through the actual list container', async () => {
  let workflowFailed = true;
  let listFailed = false;
  const workflowRequest = vi.fn(() =>
    workflowFailed
      ? new Response('{}', { status: 503 })
      : Response.json({ workflow: defaultWorkflow }),
  );
  await mount(async (url) => {
    if (url === '/admin/events') return eventList();
    if (url.endsWith('/classes')) return classesFor(classA);
    if (url.endsWith('/registration-workflow')) return workflowRequest();
    if (url.startsWith('/admin/entries?'))
      return listFailed
        ? new Response('{}', { status: 403 })
        : listResponse(itemsA);
    return new Response('{}', { status: 404 });
  }, false);
  await chooseEvent(eventA);
  expect(container.querySelector('[role="alert"]')?.textContent).toContain(
    'Statusaktionen',
  );
  expect(
    container.querySelectorAll('.nb-entry-status-menu [role="menuitem"]'),
  ).toHaveLength(0);
  workflowFailed = false;
  await click('Erneut laden');
  expect(workflowRequest).toHaveBeenCalledTimes(2);
  expect(container.textContent).not.toContain(
    'Workflow-Einstellungen konnten nicht',
  );
  listFailed = true;
  await setInput('Suche', 'Alex');
  await submitFilters();
  expect(container.querySelector('[role="alert"]')?.textContent).toContain(
    'Zugriff verweigert',
  );
  listFailed = false;
  await click('Erneut laden');
  expect(container.querySelector('[role="alert"]')).toBeNull();
  expect(container.textContent).toContain('Alex Driver');
});

it('has exactly one self-labelled Nennungen heading without the application shell', async () => {
  await mount(async (url) => {
    if (url === '/admin/events') return eventList();
    if (url.endsWith('/classes')) return classesFor(classA);
    if (url.startsWith('/admin/entries?')) return listResponse(itemsA);
    return new Response('{}', { status: 404 });
  });
  const headings = [
    ...container.querySelectorAll('h1,h2,h3,h4,h5,h6,[role="heading"]'),
  ].filter((heading) => heading.textContent?.trim() === 'Nennungen');
  expect(headings).toHaveLength(1);
  expect(headings[0]?.id).toBe('admin-entries-title');
  expect(
    container.querySelector('.admin-entries')?.getAttribute('aria-labelledby'),
  ).toBe(headings[0]?.id);
});

it('sends the pending-change filter in the real list request when the approval tab opens', async () => {
  await mount(async (url) => {
    if (url === '/admin/events') return eventList();
    if (url.endsWith('/classes')) return classesFor(classA);
    if (url.startsWith('/admin/entries?')) return listResponse(itemsA);
    return new Response('{}', { status: 404 });
  });
  await chooseEvent(eventA);
  await click('Änderungswünsche');
  await submitFilters();
  expect(
    new URL(listCalls().at(-1)!, 'http://localhost').searchParams.get(
      'pendingChanges',
    ),
  ).toBe('true');
});

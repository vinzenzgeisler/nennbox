// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, expect, it, vi } from 'vitest';
import { AdminOverview } from './AdminOverview.js';
import { overviewApi } from './overviewApi.js';
import { ApiRequestError } from '../remote/apiRequest.js';
import { overviewFixture } from './overviewFixture.js';
vi.mock('./overviewApi.js', () => ({ overviewApi: { load: vi.fn() } }));
afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});
const empty = {
  ...overviewFixture({
    eventId: 'draft',
    classes: [
      {
        classId: 'tour',
        name: 'Tour',
        occupied: 0,
        capacity: 10,
        waitlisted: 0,
        revenueCents: 0,
      },
    ],
  }),
  workflowStatuses: [],
};
it('shows an empty state for no entries even if configured classes exist', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.mocked(overviewApi.load).mockResolvedValue(empty);
  const host = document.createElement('div');
  const root = createRoot(host);
  await act(async () =>
    root.render(
      <AdminOverview
        eventId="draft"
        onOpenEntries={vi.fn()}
        onTotalChange={vi.fn()}
      />,
    ),
  );
  expect(host.textContent).toContain('Noch keine Nennungen');
  expect(host.textContent).not.toContain('konnte nicht geladen werden');
  act(() => root.unmount());
});
it('keeps transport failures as errors with retry rather than masking them as empty', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.mocked(overviewApi.load).mockRejectedValue(
    new ApiRequestError('unavailable'),
  );
  const host = document.createElement('div');
  const root = createRoot(host);
  await act(async () =>
    root.render(
      <AdminOverview
        eventId="closed"
        onOpenEntries={vi.fn()}
        onTotalChange={vi.fn()}
      />,
    ),
  );
  expect(host.textContent).toContain('konnte nicht geladen werden');
  expect(host.textContent).not.toContain('Noch keine Nennungen');
  expect(host.querySelector('button')?.textContent).toContain(
    'Erneut versuchen',
  );
  vi.mocked(overviewApi.load).mockResolvedValue(empty);
  await act(async () => host.querySelector('button')!.click());
  expect(host.textContent).toContain('Noch keine Nennungen');
  act(() => root.unmount());
});

// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { adminFetch } from '../../auth.js';
import { useAdminIdentity } from './useAdminIdentity.js';
vi.mock('../../auth.js', () => ({
  getAdminIdentity: () => ({ name: 'Member' }),
  adminFetch: vi.fn(),
}));
let root: ReturnType<typeof createRoot>, host: HTMLDivElement;
function Probe() {
  const identity = useAdminIdentity();
  return <p>{JSON.stringify(identity)}</p>;
}
beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.mocked(adminFetch).mockReset();
  host = document.createElement('div');
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  vi.unstubAllGlobals();
});
it('uses actual backend permissions without reconstructing the administrator role and avoids club reads', async () => {
  vi.mocked(adminFetch).mockResolvedValue(
    Response.json({
      role: 'admin',
      eventIds: ['own'],
      permissions: ['event:read'],
    }),
  );
  await act(async () => root.render(<Probe />));
  expect(JSON.parse(host.textContent!)).toMatchObject({
    eventScoped: true,
    clubAdmin: false,
    permissions: ['event:read'],
  });
  expect(vi.mocked(adminFetch).mock.calls.map(([path]) => path)).toEqual([
    '/admin/session',
  ]);
});
it('keeps explicitly empty permissions and loads the club profile only for an unscoped session', async () => {
  vi.mocked(adminFetch).mockImplementation(async (path) =>
    Response.json(
      String(path) === '/admin/session'
        ? { role: 'admin', permissions: [] }
        : { name: 'Club' },
    ),
  );
  await act(async () => root.render(<Probe />));
  expect(JSON.parse(host.textContent!)).toMatchObject({
    eventScoped: false,
    permissions: [],
    organization: 'Club',
  });
});
it('does not request the club profile after a rejected session', async () => {
  vi.mocked(adminFetch).mockResolvedValue(new Response('{}', { status: 404 }));
  await act(async () => root.render(<Probe />));
  expect(vi.mocked(adminFetch)).toHaveBeenCalledOnce();
  expect(JSON.parse(host.textContent!).permissions).toBeUndefined();
});

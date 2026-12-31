// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, expect, it, vi } from 'vitest';
import { AdminApplication } from './AdminApplication.js';
const state = vi.hoisted(() => ({ admin: true }));
vi.mock('./useAdminIdentity.js', () => ({
  useAdminIdentity: () => ({
    permissions: state.admin ? ['role:admin'] : [],
    clubAdmin: state.admin,
    name: 'Admin',
    role: 'Admin',
  }),
}));
vi.mock('../onboarding/LiveOnboarding.js', () => ({
  LiveOnboarding: () => <h1>Echte Einrichtung</h1>,
}));
vi.mock('./AppShell.js', () => ({ AppShell: () => <h1>Verwaltung</h1> }));
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});
for (const scenario of [
  {
    title: 'starts onboarding for first admin without events',
    admin: true,
    ok: true,
    rows: [],
    wizard: true,
  },
  {
    title: 'does not redirect a read-only member',
    admin: false,
    ok: true,
    rows: [],
    wizard: false,
  },
  {
    title: 'does not interpret failed event loading as an empty account',
    admin: true,
    ok: false,
    rows: [],
    wizard: false,
  },
  {
    title: 'does not restart onboarding for an existing draft',
    admin: true,
    ok: true,
    rows: [{ id: 'existing', name: 'Draft', slug: 'draft', status: 'draft' }],
    wizard: false,
  },
])
  it(scenario.title, async () => {
    state.admin = scenario.admin;
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    vi.stubGlobal('matchMedia', () => ({
      matches: false,
      addEventListener() {},
      removeEventListener() {},
    }));
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      Response.json(scenario.rows, { status: scenario.ok ? 200 : 503 }),
    );
    const host = document.createElement('div');
    const root = createRoot(host);
    try {
      await act(async () => root.render(<AdminApplication />));
      expect(host.textContent).toBe(
        scenario.wizard ? 'Echte Einrichtung' : 'Verwaltung',
      );
    } finally {
      act(() => root.unmount());
    }
  });

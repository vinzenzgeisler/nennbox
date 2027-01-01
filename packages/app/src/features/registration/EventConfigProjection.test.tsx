// @vitest-environment jsdom
import { act } from 'react';
import { SessionAccess } from '../shell/SessionPermissions.js';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { defaultRegistrationFormConfig as defaults } from '@nennbox/contracts';
import {
  invalidateRegistrationConfig,
  useRegistrationConfig,
} from './useRegistrationConfig.js';
const fetch = vi.fn();
vi.mock('../../auth.js', () => ({
  adminFetch: (...args: unknown[]) => fetch(...args),
}));
let root: ReturnType<typeof createRoot>;
let host: HTMLDivElement;
function Probe({ eventId = 'own' }: { eventId?: string }) {
  const state = useRegistrationConfig(eventId);
  return (
    <p>{state.loaded ? state.config.welcomeText : state.error || 'loading'}</p>
  );
}
beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  invalidateRegistrationConfig();
  fetch.mockReset();
  host = document.createElement('div');
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  vi.unstubAllGlobals();
});
it('loads only the assigned event projection, including the inherited club value', async () => {
  fetch.mockResolvedValue(
    Response.json({
      config: {},
      inheritedConfig: { ...defaults, welcomeText: 'Club welcome' },
      effectiveConfig: { ...defaults, welcomeText: 'Club welcome' },
    }),
  );
  await act(async () => root.render(<Probe />));
  expect(host.textContent).toBe('Club welcome');
  expect(fetch.mock.calls.map((call) => call[0])).toEqual([
    '/admin/events/own/registration-form-config',
  ]);
});
it.each([403, 404, 500])(
  'fails closed on event status %s without organization fallback',
  async (status) => {
    fetch.mockResolvedValue(new Response('{}', { status }));
    await act(async () => root.render(<Probe />));
    expect(host.textContent).toContain('konnten nicht geladen werden');
    expect(fetch).toHaveBeenCalledOnce();
  },
);
it('rejects an incomplete server projection instead of manufacturing defaults', async () => {
  fetch.mockResolvedValue(Response.json({ config: {} }));
  await act(async () => root.render(<Probe />));
  expect(host.textContent).not.toBe('loading');
  expect(fetch).toHaveBeenCalledOnce();
});
it('still uses the club endpoint for an explicit organization-only editor', async () => {
  fetch.mockResolvedValue(
    Response.json({ config: { ...defaults, welcomeText: 'Organization' } }),
  );
  await act(async () => root.render(<Probe eventId="" />));
  expect(host.textContent).toBe('Organization');
  expect(fetch.mock.calls[0]?.[0]).toBe(
    '/admin/organization/registration-form-config',
  );
});

it('never reads club defaults for an event member while event selection is empty', async () => {
  await act(async () =>
    root.render(
      <SessionAccess permissions={['event:read']} eventScoped={true}>
        <Probe eventId="" />
      </SessionAccess>,
    ),
  );
  expect(host.textContent).toBe('Wähle zuerst eine Veranstaltung.');
  expect(fetch).not.toHaveBeenCalled();
});

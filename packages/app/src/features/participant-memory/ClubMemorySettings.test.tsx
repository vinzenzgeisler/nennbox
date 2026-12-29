// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { defaultParticipantMemoryRetention } from '@nennbox/contracts';
import { adminFetch } from '../../auth.js';
import { SessionPermissions } from '../shell/SessionPermissions.js';
import { ClubMemorySettings } from './ClubMemorySettings.js';
vi.mock('../../auth.js', () => ({ adminFetch: vi.fn() }));
const defaults = {
  enabled: false,
  retentionDays: null,
  effectiveRetentionDays: 730,
  bounds: defaultParticipantMemoryRetention,
  storedParticipants: 0,
};
let host: HTMLDivElement;
let root: ReturnType<typeof createRoot>;
beforeEach(() => {
  (
    globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
  ).IS_REACT_ACT_ENVIRONMENT = true;
  vi.resetAllMocks();
  HTMLDialogElement.prototype.showModal = function () {
    this.setAttribute('open', '');
  };
  HTMLDialogElement.prototype.close = function () {
    this.removeAttribute('open');
  };
  vi.mocked(adminFetch).mockResolvedValue(Response.json(defaults));
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});
const flush = () =>
  act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
async function mount(permission = true, locale: 'de' | 'en' = 'de') {
  await act(async () =>
    root.render(
      <SessionPermissions.Provider
        value={permission ? ['organization:update'] : []}
      >
        <ClubMemorySettings locale={locale} />
      </SessionPermissions.Provider>,
    ),
  );
  await flush();
}
async function press(text: string) {
  const button = [...host.querySelectorAll('button')].find(
    (item) => item.textContent === text,
  );
  expect(button).toBeDefined();
  await act(async () => button!.click());
  await flush();
}
it('loads off by default, displays months, explains scope and sends the selected day value', async () => {
  await mount();
  expect(host.querySelector<HTMLInputElement>('input')!.checked).toBe(false);
  const select = host.querySelector('select')!;
  expect(select.textContent).toContain('Standard (24 Monate)');
  expect([...select.options].map((option) => option.value)).toEqual([
    'default',
    '365',
    '548',
    '730',
    '913',
    '1095',
  ]);
  expect(host.textContent).toContain(
    'Keine Gesundheitsdaten und keine Angaben Dritter',
  );
  expect(host.textContent).toContain('auch für bereits gespeicherte Angaben');
  await act(async () => {
    select.value = '548';
    select.dispatchEvent(new Event('change', { bubbles: true }));
  });
  vi.mocked(adminFetch).mockResolvedValueOnce(
    Response.json({
      ...defaults,
      retentionDays: 548,
      effectiveRetentionDays: 548,
    }),
  );
  await press('Änderungen speichern');
  expect(adminFetch).toHaveBeenLastCalledWith(
    '/admin/participant-memory',
    expect.objectContaining({
      method: 'PUT',
      body: JSON.stringify({ enabled: false, retentionDays: 548 }),
    }),
  );
  expect(host.textContent).toContain('Gedächtnis-Einstellungen gespeichert.');
});
it('requires explicit destructive confirmation before disabling and can cancel', async () => {
  vi.mocked(adminFetch).mockResolvedValue(
    Response.json({ ...defaults, enabled: true }),
  );
  await mount();
  await act(async () => host.querySelector<HTMLInputElement>('input')!.click());
  await press('Änderungen speichern');
  expect(adminFetch).toHaveBeenCalledTimes(1);
  expect(host.querySelector('dialog[open]')?.textContent).toContain(
    'Bestehende Nennungen bleiben erhalten',
  );
  await press('Abbrechen');
  expect(host.querySelector('dialog[open]')).toBeNull();
  await press('Änderungen speichern');
  vi.mocked(adminFetch).mockResolvedValueOnce(Response.json(defaults));
  await press('Ausschalten und Gedächtnis löschen');
  expect(adminFetch).toHaveBeenCalledTimes(2);
  expect(host.textContent).toContain('Gedächtnis-Einstellungen gespeichert.');
});
it('preserves input after a save failure and permits a retry', async () => {
  await mount();
  await act(async () => host.querySelector<HTMLInputElement>('input')!.click());
  vi.mocked(adminFetch).mockResolvedValueOnce(
    new Response(null, { status: 403 }),
  );
  await press('Änderungen speichern');
  expect(host.querySelector('[role="alert"]')?.textContent).toContain(
    'Eingaben bleiben erhalten',
  );
  expect(host.querySelector<HTMLInputElement>('input')!.checked).toBe(true);
  expect(host.textContent).not.toContain(
    'Gedächtnis-Einstellungen gespeichert.',
  );
});
it('does not fetch or expose controls to other roles and renders English', async () => {
  await mount(false, 'en');
  expect(adminFetch).not.toHaveBeenCalled();
  expect(host.textContent).toContain('Only administrators');
  expect(host.querySelector('input, select')).toBeNull();
});
it('retries a failed load without exposing invented defaults', async () => {
  vi.mocked(adminFetch).mockResolvedValueOnce(
    new Response(null, { status: 503 }),
  );
  await mount();
  expect(host.querySelector('input')).toBeNull();
  expect(host.querySelector('[role="alert"]')).not.toBeNull();
  await press('Erneut versuchen');
  expect(host.querySelector<HTMLInputElement>('input')!.checked).toBe(false);
});
it('preserves an unchanged legacy choice when deployment bounds become narrower', async () => {
  vi.mocked(adminFetch).mockResolvedValueOnce(
    Response.json({
      ...defaults,
      retentionDays: 365,
      bounds: { ...defaults.bounds, minimumDays: 730 },
    }),
  );
  await mount();
  await act(async () => host.querySelector<HTMLInputElement>('input')!.click());
  vi.mocked(adminFetch).mockResolvedValueOnce(
    Response.json({ ...defaults, enabled: true, retentionDays: 365 }),
  );
  await press('Änderungen speichern');
  expect(adminFetch).toHaveBeenLastCalledWith(
    '/admin/participant-memory',
    expect.objectContaining({
      method: 'PUT',
      body: JSON.stringify({ enabled: true }),
    }),
  );
});

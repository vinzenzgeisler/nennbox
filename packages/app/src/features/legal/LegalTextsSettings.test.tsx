// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { LegalTextsSettings } from './LegalTextsSettings.js';
import { PublicLegalText } from './PublicLegalText.js';
import { SessionPermissions } from '../shell/SessionPermissions.js';
const { adminFetch } = vi.hoisted(() => ({ adminFetch: vi.fn() }));
vi.mock('../../auth.js', () => ({ adminFetch }));
const oldText = '<script>alert("old")</script>\nVereinseigener Text';
const suggestion = 'Neue Vorlage';
const adopted = {
  id: 'snapshot-1',
  templateVersion: 'v1',
  text: oldText,
  createdAt: '2026-01-01T00:00:00Z',
};
const payload = () => ({
  documents: [
    {
      kind: 'privacy',
      templateVersion: 'v2',
      suggestedText: suggestion,
      adopted,
      updateAvailable: true,
    },
  ],
  context: {
    smtpProvider: 'SMTP Beispiel',
    hostingOperator: 'Verein',
    participantRetentionMonths: 24,
  },
});
let host: HTMLDivElement;
let root: ReturnType<typeof createRoot>;
const json = (value: unknown, status = 200) =>
  new Response(JSON.stringify(value), { status });
const button = (text: string) =>
  Array.from(host.querySelectorAll('button')).find(
    (item) => item.textContent === text,
  )!;
beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  adminFetch.mockReset();
  adminFetch.mockResolvedValue(json(payload()));
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
});
const render = (permissions = ['organization:update']) =>
  act(async () =>
    root.render(
      <SessionPermissions.Provider value={permissions}>
        <LegalTextsSettings />
      </SessionPermissions.Provider>,
    ),
  );
it('preserves the adopted text on template updates and only publishes explicitly', async () => {
  await render();
  expect(host.querySelector('.nb-app-view')).not.toBeNull();
  expect(
    host.querySelector('#legal-texts-privacy .nb-app-section-card'),
  ).not.toBeNull();
  expect(
    host.querySelectorAll('.nb-app-value-row').length,
  ).toBeGreaterThanOrEqual(3);
  expect(host.textContent).toContain('Vorlage, keine Rechtsberatung');
  expect(host.textContent).toContain('Eine neue Vorlage ist verfügbar');
  expect(host.querySelector('textarea')!.value).toBe(oldText);
  expect(host.querySelector('script')).toBeNull();
  expect(adminFetch).toHaveBeenCalledTimes(1);
  await act(async () => button('Vorlagenvergleich anzeigen').click());
  expect(
    Array.from(host.querySelectorAll('textarea')).map((item) => item.value),
  ).toEqual([oldText, oldText, suggestion]);
  await act(async () =>
    button('Aktuelle Vorlage in den Entwurf laden').click(),
  );
  expect(host.querySelector('textarea')!.value).toBe(suggestion);
  expect(adminFetch).toHaveBeenCalledTimes(1);
  adminFetch.mockImplementation(async (_path: string, init?: RequestInit) =>
    init?.method === 'PUT'
      ? json({})
      : json({
          ...payload(),
          documents: [
            {
              ...payload().documents[0],
              adopted: { ...adopted, templateVersion: 'v2', text: suggestion },
              updateAvailable: false,
            },
          ],
        }),
  );
  await act(async () => button('Datenschutz ausdrücklich übernehmen').click());
  const call = adminFetch.mock.calls.find(
    ([, init]) => init?.method === 'PUT',
  )!;
  expect(call[0]).toBe('/admin/legal-texts/privacy');
  expect(JSON.parse(call[1].body)).toEqual({
    templateVersion: 'v2',
    text: suggestion,
  });
  expect(host.textContent).toContain('Rechtstext übernommen.');
  expect(host.textContent).not.toContain('Eine neue Vorlage ist verfügbar');
});
it('keeps read-only users from adopting or modifying text', async () => {
  await render([]);
  expect(host.querySelector('textarea')!.disabled).toBe(true);
  expect(button('Datenschutz ausdrücklich übernehmen')).toBeUndefined();
  expect(button('Aktuelle Vorlage in den Entwurf laden')).toBeUndefined();
});
it('reports failed adoption without pretending success', async () => {
  await render();
  adminFetch.mockResolvedValue(json({}, 500));
  await act(async () => button('Datenschutz ausdrücklich übernehmen').click());
  expect(host.textContent).toContain(
    'Speichern oder Bestätigen fehlgeschlagen',
  );
  expect(host.textContent).not.toContain('Rechtstext übernommen.');
  expect(host.querySelector('textarea')!.value).toBe(oldText);
});
it('shows load failure without an editable empty template', async () => {
  adminFetch.mockRejectedValue(new Error('offline'));
  await render();
  expect(host.textContent).toContain(
    'Rechtstexte konnten nicht geladen werden.',
  );
  expect(host.querySelector('textarea')).toBeNull();
});
it('renders public legal text as escaped plain text without admin access', async () => {
  const request = vi
    .fn()
    .mockResolvedValue(
      json({ kind: 'privacy', text: oldText, templateVersion: 'v1' }),
    );
  vi.stubGlobal('fetch', request);
  await act(async () => root.render(<PublicLegalText kind="privacy" />));
  expect(host.textContent).toContain(oldText);
  expect(host.querySelector('script')).toBeNull();
  expect(adminFetch).not.toHaveBeenCalled();
  expect(request).toHaveBeenCalledWith(
    '/public/legal-texts/privacy',
    expect.anything(),
  );
});
it('does not expose a suggested template if no public text is available', async () => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(json({}, 404)));
  await act(async () => root.render(<PublicLegalText kind="health" />));
  expect(host.querySelector('[role="alert"]')!.textContent).toContain(
    'noch nicht veröffentlicht',
  );
  expect(host.textContent).not.toContain(suggestion);
});

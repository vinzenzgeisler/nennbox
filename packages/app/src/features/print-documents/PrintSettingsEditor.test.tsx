// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { SessionPermissions } from '../shell/SessionPermissions.js';
import { PrintSettingsEditor } from './PrintSettingsEditor.js';
import { loadPrintSettings, savePrintSettings } from './printApi.js';

vi.mock('./printApi.js', async (original) => ({
  ...(await original<object>()),
  loadPrintSettings: vi.fn(),
  savePrintSettings: vi.fn(),
}));
const settings = {
  waiverText: 'Vereinstext',
  stations: ['paperwork'],
  fields: ['driver'],
  waiverMode: 'on_site' as const,
};
let host: HTMLDivElement;
let root: ReturnType<typeof createRoot>;
const button = (label: string) =>
  [...host.querySelectorAll('button')].find(
    (item) => item.textContent === label,
  )!;
async function render(eventId = 'event-a', permissions = ['event:write']) {
  await act(async () =>
    root.render(
      <SessionPermissions.Provider value={permissions}>
        <PrintSettingsEditor eventId={eventId} />
      </SessionPermissions.Provider>,
    ),
  );
}
beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.mocked(loadPrintSettings).mockResolvedValue(settings);
  vi.mocked(savePrintSettings).mockResolvedValue(undefined);
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.resetAllMocks();
  vi.unstubAllGlobals();
});
it('loads and saves existing settings inline without a print dialog', async () => {
  await render();
  expect(host.querySelector('.nb-app-view')).not.toBeNull();
  expect(
    [...host.querySelectorAll('.nb-app-section-card h2')].map(
      (heading) => heading.textContent,
    ),
  ).toEqual(['Haftverzicht', 'Stempelkarte']);
  expect(host.querySelectorAll('.nb-app-grid-two > fieldset')).toHaveLength(2);
  expect(host.querySelector('[role=dialog]')).toBeNull();
  expect(
    [...host.querySelectorAll('h2')].map((heading) => heading.textContent),
  ).toEqual(['Druckeinstellungen', 'Haftverzicht', 'Stempelkarte']);
  expect(
    host.querySelector('textarea')?.closest('section')?.querySelector('h2')
      ?.textContent,
  ).toBe('Haftverzicht');
  expect(
    host
      .querySelector('.nb-app-grid-two > fieldset')
      ?.closest('section')
      ?.querySelector('h2')?.textContent,
  ).toBe('Stempelkarte');
  expect(host.querySelector('textarea')?.value).toBe('Vereinstext');
  await act(async () => button('Druckeinstellungen speichern').click());
  expect(savePrintSettings).toHaveBeenCalledWith(
    'event-a',
    settings,
    expect.any(AbortSignal),
  );
  expect(host.textContent).toContain('Druckeinstellungen gespeichert.');
});
it('does not allow saving without event:write', async () => {
  await render('event-a', ['entry:print']);
  expect(button('Druckeinstellungen speichern').disabled).toBe(true);
  expect(host.querySelector('textarea')?.disabled).toBe(true);
  expect(savePrintSettings).not.toHaveBeenCalled();
});
it('retries a failed load and reports a failed save', async () => {
  vi.mocked(loadPrintSettings).mockRejectedValueOnce(new Error('offline'));
  await render();
  expect(host.textContent).toContain('konnten nicht geladen werden');
  await act(async () => button('Erneut laden').click());
  vi.mocked(savePrintSettings).mockRejectedValueOnce(
    new Error('Speichern fehlgeschlagen.'),
  );
  await act(async () => button('Druckeinstellungen speichern').click());
  expect(host.textContent).toContain('Speichern fehlgeschlagen.');
});
it('disables saving when all fields are deselected', async () => {
  await render();
  const field = [...host.querySelectorAll('label')]
    .find((label) => label.textContent?.includes('Fahrer'))!
    .querySelector('input')!;
  await act(async () => field.click());
  expect(button('Druckeinstellungen speichern').disabled).toBe(true);
});
it('offers the three waiver procedures and saves the chosen one', async () => {
  await render();
  const radios = [
    ...host.querySelectorAll<HTMLInputElement>('input[name="waiver-mode"]'),
  ];
  expect(radios).toHaveLength(3);
  expect(
    radios.map(
      (radio) => radio.closest('label')?.querySelector('strong')?.textContent,
    ),
  ).toEqual([
    'Vor Ort unterschreiben und nachhalten',
    'Vorab zum Ausdrucken bereitstellen',
    'Nicht nachhalten',
  ]);
  expect(radios.map((radio) => radio.checked)).toEqual([true, false, false]);
  expect(host.textContent).toContain('kein Haken, kein Zähler');
  await act(async () => radios[2]!.click());
  await act(async () => button('Druckeinstellungen speichern').click());
  expect(savePrintSettings).toHaveBeenCalledWith(
    'event-a',
    { ...settings, waiverMode: 'off' },
    expect.any(AbortSignal),
  );
});
it('locks the waiver procedure without event:write', async () => {
  await render('event-a', ['entry:print']);
  expect(
    [
      ...host.querySelectorAll<HTMLInputElement>('input[name="waiver-mode"]'),
    ].every((radio) => radio.disabled),
  ).toBe(true);
});

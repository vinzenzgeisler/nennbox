// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import { PortalLocaleProvider } from './PortalLocale.js';
import { DriverPortalLifecycle } from './DriverPortalLifecycle.js';
import { DriverPortalEntry } from './DriverPortalEntry.js';
import type { View } from './driverPortalTypes.js';

const entry: View['entries'][number] = {
  id: 'one',
  driverName: 'Fahrer',
  className: 'Open',
  status: 'accepted',
  statusCategory: 'accepted',
  statusLabelDe: null,
  waitlistPosition: null,
  notes: [],
  startNumber: null,
  vehicle: 'Auto',
  documents: [],
};
const base: View = {
  eventName: 'Fahrt',
  startsOn: '2099-01-01',
  endsOn: '2099-01-02',
  entries: [entry],
  messages: [],
  payment: null,
};
async function render(
  view: View,
  locale: 'de' | 'en' = 'de',
  withEntry = false,
) {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  const host = document.createElement('div');
  const root = createRoot(host);
  await act(async () =>
    root.render(
      <PortalLocaleProvider locale={locale}>
        <DriverPortalLifecycle view={view} />
        {withEntry && (
          <DriverPortalEntry
            entry={view.entries[0]!}
            view={view}
            working={false}
            upload={async () => {}}
            changeActions={{
              save: async () => true,
              withdraw: async () => {},
              deleteHealth: async () => true,
            }}
            setWithdrawId={() => {}}
            onUnlock={() => {}}
          />
        )}
      </PortalLocaleProvider>,
    ),
  );
  const text = host.textContent;
  const uploads = host.querySelectorAll('input[type=file]').length;
  const edits = host.querySelectorAll('.driver-portal-correction').length;
  await act(async () => root.unmount());
  return { text, uploads, edits };
}
it('does not present a future event as finished', async () => {
  expect((await render(base)).text).toBe('');
});
it('explains remaining access after the event without promising a refund', async () => {
  const { text } = await render({ ...base, endsOn: '2020-01-01' });
  expect(text).toContain('Die Veranstaltung ist beendet');
  expect(text).toContain('Belege abrufen');
});
it('explains a withdrawal without implying other starts are cancelled', async () => {
  const { text } = await render({
    ...base,
    entries: [{ ...entry, statusCategory: 'withdrawn' }],
  });
  expect(text).toContain('Weitere Starts dieser Anmeldung bleiben bestehen');
  expect(text).toContain('nicht automatisch');
});
it('hides unusable edit and withdrawal controls in the archive', async () => {
  const result = await render({ ...base, eventStatus: 'archived' }, 'de', true);
  expect(result.text).toContain('archiviert');
  expect(result.text).not.toContain('Nennung zurückziehen');
  expect(result.edits).toBe(0);
  expect(result.uploads).toBe(0);
});
it('also describes archive access in English', async () => {
  expect(
    (await render({ ...base, eventStatus: 'archived' }, 'en')).text,
  ).toContain('Changes and new messages are no longer possible');
});

it('explains an office rejection without offering self-acceptance or an automatic refund', async () => {
  const { text } = await render({
    ...base,
    entries: [{ ...entry, statusCategory: 'rejected' }],
  });
  expect(text).toContain('Absage durch das Nennbüro');
  expect(text).toContain('nicht selbst auslösen');
});

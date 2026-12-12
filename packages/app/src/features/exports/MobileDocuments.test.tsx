// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, expect, it, vi } from 'vitest';
import { MobileDocuments } from './MobileDocuments.js';
import { MobileShellContext } from '../shell/MobileShellContext.js';
(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;
let root: ReturnType<typeof createRoot>;
let host: HTMLDivElement;
afterEach(() => {
  act(() => root?.unmount());
  host?.remove();
});
it('opens CSV creation and history from grouped rows with a single local header and back path', () => {
  const navigate = vi.fn();
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  act(() =>
    root.render(
      <MobileShellContext.Provider
        value={{ navigate, headerSlot: null, setSearch: vi.fn() }}
      >
        <MobileDocuments
          form={<p>CSV editor</p>}
          history={<p>Export downloads</p>}
        />
      </MobileShellContext.Provider>,
    ),
  );
  const press = (label: string) => {
    const button = [...host.querySelectorAll('button')].find(
      (item) =>
        item.textContent?.trim() === label ||
        item.getAttribute('aria-label') === label,
    );
    expect(button, label).toBeDefined();
    act(() => button!.click());
  };
  expect(host.querySelectorAll('.nb-mgroup .nb-mrow')).toHaveLength(2);
  expect(host.textContent).not.toContain('CSV editor');
  press('Nennliste als CSV');
  expect(host.querySelectorAll('h1')).toHaveLength(1);
  expect(host.querySelector('h1')?.textContent).toBe('Nennliste als CSV');
  expect(host.textContent).toContain('CSV editor');
  press('Alle Dokumente');
  press('Bisherige Exporte');
  expect(host.textContent).toContain('Export downloads');
  press('Alle Dokumente');
  press('Zurück zur Übersicht');
  expect(navigate).toHaveBeenCalledWith('overview');
});

it('keeps only the back navigation when no event provides export content', () => {
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  act(() =>
    root.render(
      <MobileDocuments form={null} history={null}>
        <p>Wähle eine Veranstaltung.</p>
      </MobileDocuments>,
    ),
  );
  expect(host.querySelector('h1')?.textContent).toBe('Dokumente');
  expect(host.querySelector('.nb-mgroup')).toBeNull();
  expect(host.querySelectorAll('button')).toHaveLength(1);
  expect(host.textContent).toContain('Wähle eine Veranstaltung.');
});

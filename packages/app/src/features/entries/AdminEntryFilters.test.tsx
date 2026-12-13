// @vitest-environment jsdom
import { act, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, expect, it, vi } from 'vitest';
import { AdminEntryFilters } from './AdminEntryFilters.js';
import { initialQuery, type EntryQuery } from './AdminEntriesModel.js';

afterEach(() => vi.unstubAllGlobals());

it('names the drilldown filters from the overview and removes them again', () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  let query: EntryQuery = initialQuery;
  function Harness() {
    const [draft, setDraft] = useState<EntryQuery>({
      ...initialQuery,
      paymentStatus: 'outstanding',
      missingDocuments: 'true',
      pendingChanges: 'true',
    });
    query = draft;
    return (
      <AdminEntryFilters
        draft={draft}
        setDraft={setDraft}
        changeSort={() => undefined}
        classes={[]}
      />
    );
  }
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);
  act(() => root.render(<Harness />));
  try {
    expect(host.textContent).toContain('Zahlung: Offen oder teilweise bezahlt');
    expect(host.textContent).toContain('Unterlagen fehlen');
    expect(host.textContent).toContain('Änderungswünsche: Freigabe ausstehend');
    const removeChanges = host.querySelector<HTMLButtonElement>(
      '[aria-label="Änderungswunschfilter entfernen"]',
    )!;
    act(() => removeChanges.click());
    expect(query.pendingChanges).toBe('');
    const remove = [...host.querySelectorAll('button')].find(
      (button) =>
        button.getAttribute('aria-label') ===
        'Filter fehlende Unterlagen entfernen',
    );
    expect(remove).toBeDefined();
    act(() => remove!.click());
    expect(query.missingDocuments).toBe('');
    expect(query.paymentStatus).toBe('outstanding');
    expect(host.textContent).not.toContain('Unterlagen fehlen');
  } finally {
    act(() => root.unmount());
    host.remove();
  }
});

it('keeps the warning filter inside the filter panel and shows it as a removable chip', () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  function Harness() {
    const [value, setValue] = useState('all');
    return (
      <AdminEntryFilters
        draft={initialQuery}
        setDraft={() => undefined}
        changeSort={() => undefined}
        classes={[]}
        warningFilter={{
          value,
          onChange: setValue,
          disabled: false,
          count: 3,
        }}
      />
    );
  }
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);
  act(() => root.render(<Harness />));
  try {
    const panel = host.querySelector('.nb-entry-filter-options')!;
    expect(
      panel.contains(host.querySelector('select option[value="with"]')),
    ).toBe(true);
    expect(host.querySelector('.nb-active-filters')).toBeNull();
    const filterSelect = [
      ...host.querySelectorAll<HTMLSelectElement>('select'),
    ].find((item) => item.querySelector('option[value="with"]'))!;
    expect(filterSelect.textContent).toContain('Mit Warnungen (3)');
    act(() => {
      filterSelect.value = 'with';
      filterSelect.dispatchEvent(new Event('change', { bubbles: true }));
    });
    const chip = host.querySelector<HTMLButtonElement>(
      '.nb-active-filters button',
    )!;
    expect(chip.textContent).toContain('Mit Warnungen');
    expect(chip.getAttribute('aria-label')).toBe('Warnungsfilter entfernen');
    act(() => chip.click());
    expect(host.querySelector('.nb-active-filters')).toBeNull();
    expect(filterSelect.value).toBe('all');
  } finally {
    act(() => root.unmount());
    host.remove();
  }
});

it('does not show a warning chip while warnings are not loaded', () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);
  act(() =>
    root.render(
      <AdminEntryFilters
        draft={initialQuery}
        setDraft={() => undefined}
        changeSort={() => undefined}
        classes={[]}
        warningFilter={{
          value: 'with',
          onChange: () => undefined,
          disabled: true,
          count: 0,
        }}
      />,
    ),
  );
  try {
    expect(host.querySelector('.nb-active-filters')).toBeNull();
  } finally {
    act(() => root.unmount());
    host.remove();
  }
});

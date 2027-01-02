// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterAll, beforeAll, expect, it, vi } from 'vitest';
import { WorkflowStatusesEditor } from './WorkflowStatusesEditor.js';
import { defaultWorkflow } from './default-workflow.js';

beforeAll(() => vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true));
afterAll(() => vi.unstubAllGlobals());

it('explains all five unchanged meanings at the field and explicitly reserves new review statuses', () => {
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);
  const updateStatus = vi.fn();
  const updateWorkflow = vi.fn();
  try {
    act(() =>
      root.render(
        <WorkflowStatusesEditor
          workflow={defaultWorkflow}
          updateStatus={updateStatus}
          updateWorkflow={updateWorkflow}
        />,
      ),
    );
    expect(host.textContent).toContain(
      'Für die meisten Vereine reicht die Vorlage',
    );
    const field = host.querySelector<HTMLSelectElement>(
      '[aria-label="Status 1: Was passiert mit dem Platz?"]',
    )!;
    expect(
      [...field.options].map(({ value, textContent }) => [value, textContent]),
    ).toEqual([
      ['pending', 'Platz bleibt reserviert (Offen)'],
      ['accepted', 'Platz ist bestätigt (Zugelassen)'],
      ['rejected', 'Platz wird frei (Abgelehnt)'],
      ['waitlisted', 'Wartet auf einen freien Platz (Warteliste)'],
      ['withdrawn', 'Platz wird frei (Zurückgezogen)'],
    ]);
    for (const select of host.querySelectorAll<HTMLSelectElement>(
      '[aria-describedby]',
    )) {
      const hint = document.getElementById(
        select.getAttribute('aria-describedby')!,
      )!;
      expect(hint.textContent).toContain('Klassenplatz');
      expect(hint.textContent).toContain('Startnummern');
      expect(hint.textContent).toContain('Nachrücken');
      expect(hint.textContent).toContain('Mails');
    }
    act(() => {
      field.value = 'waitlisted';
      field.dispatchEvent(new Event('change', { bubbles: true }));
    });
    expect(updateStatus).toHaveBeenCalledWith(0, { category: 'waitlisted' });
    act(() =>
      [...host.querySelectorAll('button')]
        .find((button) => button.textContent === 'Status hinzufügen')!
        .click(),
    );
    const next = updateWorkflow.mock.calls[0]![0];
    expect(next.statuses.at(-1)).toMatchObject({
      category: 'pending',
      labels: { de: 'In Prüfung', en: 'Under review' },
    });
    expect(next.statuses.slice(0, -1)).toEqual(defaultWorkflow.statuses);
    expect(next.transitions).toEqual(defaultWorkflow.transitions);
    expect(host.textContent).toContain(
      'Neue Status starten mit „Platz bleibt reserviert (Offen)“',
    );
  } finally {
    act(() => root.unmount());
    host.remove();
  }
});

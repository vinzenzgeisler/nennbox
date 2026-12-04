// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterAll, beforeAll, expect, it, vi } from 'vitest';
import { validateEntryWorkflow, type EntryWorkflow } from '@nennbox/core';
import {
  WorkflowTemplates,
  templateWorkflow,
  workflowTemplates,
} from './WorkflowTemplates.js';

beforeAll(() => vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true));
afterAll(() => vi.unstubAllGlobals());

it.each(workflowTemplates)(
  '$key produces an activatable workflow using the real server validator',
  ({ key }) => {
    const workflow = templateWorkflow(key);
    expect(validateEntryWorkflow(workflow as EntryWorkflow)).toEqual([]);
    expect(
      workflow.statuses.find((status) => status.key === 'accepted')?.labels.de,
    ).toBe('Zugelassen');
    expect(workflow.transitions).toContainEqual({
      from: 'waitlisted',
      to: 'accepted',
      reasonRequired: false,
    });
  },
);

it.each(workflowTemplates)(
  '$key selects the validated template through the real UI callback',
  ({ key, title }) => {
    const onSelect = vi.fn();
    const host = document.createElement('div');
    const root = createRoot(host);
    try {
      act(() => root.render(<WorkflowTemplates onSelect={onSelect} />));
      const button = [...host.querySelectorAll('button')].find(
        (item) => item.textContent === title + ' verwenden',
      )!;
      act(() => button.click());
      expect(onSelect).toHaveBeenCalledOnce();
      expect(onSelect).toHaveBeenCalledWith(templateWorkflow(key));
      expect(
        validateEntryWorkflow(onSelect.mock.calls[0]![0] as EntryWorkflow),
      ).toEqual([]);
    } finally {
      act(() => root.unmount());
    }
  },
);

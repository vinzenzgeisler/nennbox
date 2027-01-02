import { describe, expect, it } from 'vitest';
import { validateEntryWorkflow } from '@nennbox/core';
import {
  variantWorkflow,
  workflowVariants,
} from './workflow-variants-config.js';

describe('workflow variant matrix (#498)', () => {
  it('covers the complete factorial without duplicate scenarios', () => {
    expect(workflowVariants).toHaveLength(288);
    expect(new Set(workflowVariants.map((v) => v.id)).size).toBe(288);
    expect(
      new Set(
        workflowVariants.map((v) =>
          JSON.stringify(
            v,
            Object.keys(v).filter((key) => key !== 'id'),
          ),
        ),
      ).size,
    ).toBe(288);
    for (const flag of [
      'waitlist',
      'rejection',
      'preselection',
      'custom',
    ] as const)
      expect(workflowVariants.filter((v) => v[flag])).toHaveLength(144);
    for (const method of ['online', 'transfer', 'cash'])
      expect(workflowVariants.filter((v) => v.method === method)).toHaveLength(
        96,
      );
    for (const mode of ['on_site', 'advance', 'off'])
      expect(workflowVariants.filter((v) => v.waiver === mode)).toHaveLength(
        96,
      );
  });
  it.each(workflowVariants)(
    '$id: every non-terminal state has an exit',
    (v) => {
      const workflow = variantWorkflow(v);
      expect(validateEntryWorkflow(workflow)).toEqual([]);
      for (const status of workflow.statuses)
        expect(
          workflow.transitions.some((t) => t.from === status.id),
          status.id,
        ).toBe(true);
      expect(workflow.statuses.some((s) => s.category === 'waitlisted')).toBe(
        v.waitlist,
      );
      expect(workflow.statuses.some((s) => s.category === 'rejected')).toBe(
        v.rejection,
      );
    },
  );
});

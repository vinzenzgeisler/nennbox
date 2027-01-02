import { describe, expect, it } from 'vitest';
import { defaultEntryWorkflow, type EntryWorkflow } from './workflow-model.js';
import { validateEntryWorkflow } from './status-projection.js';

const without = (removed: readonly string[]): EntryWorkflow => ({
  ...defaultEntryWorkflow,
  statuses: defaultEntryWorkflow.statuses.filter(
    (s) => !removed.includes(s.key),
  ),
  transitions: defaultEntryWorkflow.transitions.filter(
    (t) => !removed.includes(t.from) && !removed.includes(t.to),
  ),
});

describe('optional workflow categories (#498)', () => {
  // Tracked quality gap: no explicit terminal metadata exists. This expected
  // failure encodes the desired guard and must become a normal test after design.
  it.fails('rejects an undeclared non-terminal dead end (#498, gap G2)', () => {
    const workflow = {
      ...defaultEntryWorkflow,
      transitions: defaultEntryWorkflow.transitions.filter(
        (t) => t.from !== 'accepted',
      ),
    };
    expect(validateEntryWorkflow(workflow)).toContain(
      'Non-terminal status has no exit: accepted',
    );
  });
  it.each([['waitlisted'], ['rejected'], ['waitlisted', 'rejected']])(
    'allows a workflow without %j',
    (...removed) => expect(validateEntryWorkflow(without(removed))).toEqual([]),
  );
  it.each(['accepted', 'withdrawn'])('still requires %s', (category) => {
    expect(validateEntryWorkflow(without([category]))).toContain(
      'Unreachable category: ' + category,
    );
  });
  it.each(['waitlisted', 'rejected'])(
    'still requires present %s to be reachable',
    (category) => {
      expect(
        validateEntryWorkflow({
          ...defaultEntryWorkflow,
          transitions: defaultEntryWorkflow.transitions.filter(
            (t) => t.to !== category,
          ),
        }),
      ).toContain('Workflow contains unreachable statuses');
    },
  );
});

import type { EntryResponse as Entry } from '@nennbox/contracts';
import type { WorkflowView } from '../AdminEntriesModel.js';
import { statusSteps, type StatusStep } from './EntryActionRail.js';
/** Only trigger a cancellation that the existing workflow/action permissions allow. */
export function duplicateCancelAction(
  entry: Entry,
  workflow: WorkflowView | null,
  onStatus: (step: StatusStep) => void,
) {
  const step = statusSteps(entry, workflow).others.find(
    (step) =>
      workflow?.statuses.find((status) => (status.id ?? status.key) === step.to)
        ?.category === 'withdrawn',
  );
  return step ? () => onStatus(step) : undefined;
}

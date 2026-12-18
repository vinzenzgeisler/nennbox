import type { EntryWorkflowCategory } from '../../workflow-model.js';

/** Category changes, not organizer-defined status IDs, determine participant events. */
export function participantStatusEvent(
  previous: EntryWorkflowCategory | null | undefined,
  next: EntryWorkflowCategory | null,
): 'accepted' | 'rejected' | 'waitlist-promoted' | null {
  if (previous === next) return null;
  if (next === 'accepted')
    return previous === 'waitlisted' ? 'waitlist-promoted' : 'accepted';
  return next === 'rejected' ? 'rejected' : null;
}

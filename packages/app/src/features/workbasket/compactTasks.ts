import type { WorkbasketTask } from './workbasketModel.js';

/** A duplicate pair is one review item, even if several rules flag both entries. */
export function compactTasks(tasks: WorkbasketTask[]): WorkbasketTask[] {
  const seen = new Set<string>();
  return tasks.filter((task) => {
    if (!task.ruleId.startsWith('duplicate')) return true;
    const key = [
      task.entryId,
      ...(task.relatedEntries ?? []).map((entry) => entry.id),
    ]
      .filter(Boolean)
      .sort()
      .join(':');
    if (!key) return true;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

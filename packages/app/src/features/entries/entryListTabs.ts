import type { EntryQuery, WorkflowView } from './AdminEntriesModel.js';

/** Status tabs of the list: all, change requests, then one tab per workflow status. */
export function entryListTabs(
  draft: EntryQuery,
  workflow: WorkflowView | null,
  counts: Record<string, number>,
) {
  const countAll = Object.values(counts).reduce((sum, value) => sum + value, 0);
  const tabs = [
    { id: 'all', label: 'Alle', count: countAll },
    { id: 'changes:pending', label: 'Änderungswünsche' },
    ...(workflow?.statuses ?? []).map((status) => ({
      id: status.id ?? status.key,
      label: status.labels.de,
      count: counts[status.id ?? status.key] ?? 0,
    })),
  ];
  const selectedTab =
    draft.pendingChanges === 'true'
      ? 'changes:pending'
      : draft.acceptanceStatus || 'all';
  return { tabs, selectedTab };
}

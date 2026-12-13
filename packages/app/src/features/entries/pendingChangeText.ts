import type { EntryResponse } from '@nennbox/contracts';
import { changeFieldLabels } from './detail/entryChangeRequests.js';

export function pendingChangeText(entry: EntryResponse): string | null {
  const changes = entry.pendingChangeSummary;
  if (!changes?.length) return null;
  const fields = [
    ...new Set(changes.map((change) => changeFieldLabels[change.fieldKey])),
  ];
  const first = changes.reduce((a, b) =>
    a.requestedAt < b.requestedAt ? a : b,
  );
  return `Beantragt: ${fields.join(', ')} · ${new Date(first.requestedAt).toLocaleDateString('de-DE')}`;
}

import { z } from 'zod';
import { EntryChangeSchema, type EntryChange } from '@nennbox/contracts';
import { apiRequest } from '../remote/apiRequest.js';
import type { WorkbasketTask } from './workbasketModel.js';

/** One office task per entry, regardless of how many fields need approval. */
export function entryChangeTasks(changes: EntryChange[]): WorkbasketTask[] {
  const entries = new Map<string, EntryChange[]>();
  for (const change of changes) {
    if (change.status !== 'pending') continue;
    const group = entries.get(change.entryId) ?? [];
    group.push(change);
    entries.set(change.entryId, group);
  }
  return [...entries.values()].map((group) => {
    const first = group[0]!;
    return {
      ruleId: 'entryChanges',
      severity: 'task',
      entryId: first.entryId,
      classId: '',
      fields: group.map((item) => item.fieldKey),
      reason: `${group.length} ${group.length === 1 ? 'Änderungsanfrage' : 'Änderungsanfragen'} prüfen`,
      ...(first.participant
        ? {
            entry: {
              id: first.entryId,
              name: first.participant.name,
              startNumber: first.participant.startNumber,
              organizationCode: null,
              className: first.participant.vehicle,
              createdAt: first.requestedAt,
            },
          }
        : {}),
    };
  });
}

export async function loadEntryChangeTasks(
  eventId: string,
  signal: AbortSignal,
) {
  const { items } = await apiRequest(
    `/admin/events/${encodeURIComponent(eventId)}/entry-changes?status=pending`,
    z.object({ items: z.array(EntryChangeSchema) }),
    { signal },
  );
  return entryChangeTasks(items);
}

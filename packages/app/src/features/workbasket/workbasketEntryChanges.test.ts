import { expect, it } from 'vitest';
import type { EntryChange } from '@nennbox/contracts';
import { entryChangeTasks } from './workbasketEntryChanges.js';

it('groups pending fields into one actionable task per entry and ignores decisions', () => {
  const base: EntryChange = {
    id: 'change',
    entryId: 'entry',
    eventId: 'event',
    fieldKey: 'year',
    oldValue: 1960,
    newValue: 1961,
    status: 'pending',
    requestedAt: '2026-12-01T10:00:00Z',
    decidedAt: null,
    decidedBy: null,
    decisionReason: null,
    participant: {
      name: 'Anna Beispiel',
      startNumber: '47',
      vehicle: 'BMW 2002',
    },
  };
  const tasks = entryChangeTasks([
    base,
    { ...base, id: 'second', fieldKey: 'model' },
    { ...base, id: 'decided', status: 'accepted' },
    {
      ...base,
      id: 'other',
      entryId: 'other',
      participant: undefined,
    } as EntryChange,
  ]);
  expect(tasks).toHaveLength(2);
  expect(tasks[0]).toMatchObject({
    entryId: 'entry',
    ruleId: 'entryChanges',
    fields: ['year', 'model'],
    reason: '2 Änderungsanfragen prüfen',
    entry: { name: 'Anna Beispiel', startNumber: '47' },
  });
  expect(tasks[1]?.reason).toBe('1 Änderungsanfrage prüfen');
});

import { expect, it } from 'vitest';
import { duplicatePairKey } from './duplicate-pairs.js';
import { duplicateTasks } from './workbasket-duplicates.js';
import { resolveWorkbasketConfig } from './workbasket-config.js';
import type { WorkbasketEntry } from './workbasket-model.js';
const entry = (id: string): WorkbasketEntry => ({
  id,
  classId: 'c',
  createdAt: '2026-01-01',
  status: 'pending',
  paid: true,
  documentsComplete: true,
  firstName: 'Max',
  lastName: 'Muster',
  dateOfBirth: '1990-01-01',
  email: 'max@example.org',
});
const tasks = (ids: string[], dismissed: string[]) =>
  duplicateTasks(
    ids.map(entry),
    new Map(),
    resolveWorkbasketConfig(),
    new Set(dismissed),
  ).filter((task) => task.ruleId === 'duplicatePerson');
it('canonicalizes unordered pairs including uppercase UUIDs', () => {
  expect(duplicatePairKey('B', 'a')).toBe('a:b');
  expect(duplicatePairKey('a', 'B')).toBe('a:b');
});
it('removes the person warning in both directions for exactly the dismissed pair', () => {
  expect(tasks(['a', 'b'], [])).toHaveLength(2);
  expect(tasks(['a', 'b'], ['a:b'])).toEqual([]);
});
it('still warns about a third entry and never suppresses start-number conflicts', () => {
  const result = tasks(['a', 'b', 'c'], ['a:b']);
  expect(result).toHaveLength(3);
  for (const task of result)
    expect(
      task.related?.some(
        (other) => duplicatePairKey(task.entryId!, other.id) === 'a:b',
      ),
    ).toBe(false);
});
it('keeps actual vehicle and start-number conflicts after dismissing a person pair', () => {
  const rows = ['a', 'b'].map((id) => ({
    ...entry(id),
    vehicleId: 'v',
    startNumber: '42',
  }));
  const result = duplicateTasks(
    rows,
    new Map(),
    resolveWorkbasketConfig(),
    new Set(['a:b']),
  );
  expect(result.filter((task) => task.ruleId === 'duplicatePerson')).toEqual(
    [],
  );
  expect(
    result.filter((task) => task.ruleId === 'duplicateVehicle'),
  ).toHaveLength(2);
  expect(
    result.filter((task) => task.ruleId === 'duplicateStartNumber'),
  ).toHaveLength(2);
});

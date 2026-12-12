import { expect, it } from 'vitest';
import { compactTasks } from './compactTasks.js';
import type { WorkbasketTask } from './workbasketModel.js';

const entry = (id: string) => ({
  id,
  name: id,
  startNumber: id,
  organizationCode: null,
  className: 'Klasse',
  createdAt: '2026-12-12',
});
const task = (
  id: string,
  related: string,
  ruleId = 'duplicatePerson',
): WorkbasketTask => ({
  ruleId,
  entryId: id,
  classId: 'class',
  reason: 'Grund',
  fields: [],
  severity: 'warning',
  entry: entry(id),
  relatedEntries: [{ ...entry(related), fields: [] }],
});
it('shows a duplicate pair once across rules and directions without dropping other work', () => {
  const first = task('169', '69');
  const other = task('169', '69', 'year');
  expect(
    compactTasks([
      first,
      task('69', '169'),
      task('169', '69', 'duplicateVehicle'),
      other,
    ]),
  ).toEqual([first, other]);
});
it('keeps distinct pairs and tasks without identities', () => {
  const first = task('1', '2');
  const second = task('1', '3');
  expect(compactTasks([first, second])).toEqual([first, second]);
});

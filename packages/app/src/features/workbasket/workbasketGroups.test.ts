import { expect, it } from 'vitest';
import { groupTasks, type WorkbasketTask } from './workbasketModel.js';

const task = (
  ruleId: string,
  severity: 'warning' | 'task' = 'task',
): WorkbasketTask => ({
  ruleId,
  severity,
  entryId: ruleId,
  classId: 'class',
  reason: ruleId,
  fields: [],
});

it('groups by kind of work in working order and leaves empty kinds out', () => {
  const groups = groupTasks([
    task('ready'),
    task('paymentOpen'),
    task('missingDocuments'),
    task('entryChanges'),
    task('year', 'warning'),
  ]);
  expect(groups.map((group) => group.kind.key)).toEqual([
    'review',
    'changes',
    'documents',
    'payments',
    'approvals',
  ]);
  expect(groupTasks([task('paymentOpen')]).map((g) => g.kind.key)).toEqual([
    'payments',
  ]);
});

it('keeps the engine priority inside a group and never drops an unknown rule', () => {
  const groups = groupTasks([
    task('brandNewRule'),
    task('displacement', 'warning'),
    task('expiredLicense', 'warning'),
    task('missingDocuments'),
  ]);
  const review = groups.find((group) => group.kind.key === 'review')!;
  expect(review.tasks.map((t) => t.ruleId)).toEqual([
    'displacement',
    'brandNewRule',
  ]);
  const documents = groups.find((group) => group.kind.key === 'documents')!;
  expect(documents.tasks.map((t) => t.ruleId)).toEqual([
    'expiredLicense',
    'missingDocuments',
  ]);
});

it('offers a bulk action only for the three rules that have one', () => {
  const kinds = groupTasks([
    task('ready'),
    task('paymentOpen'),
    task('missingDocuments'),
    task('year', 'warning'),
  ]).map((group) => [group.kind.key, group.kind.bulkRule ?? null]);
  expect(kinds).toEqual([
    ['review', null],
    ['documents', 'missingDocuments'],
    ['payments', 'paymentOpen'],
    ['approvals', 'ready'],
  ]);
});

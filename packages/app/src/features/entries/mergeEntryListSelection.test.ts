import { expect, it } from 'vitest';
import type { EntryResponse as Entry } from '@nennbox/contracts';
import { mergeEntryListSelection } from './mergeEntryListSelection.js';

const summary = [{ fieldKey: 'make', requestedAt: '2026-12-21T12:00:00Z' }];
const entry = (values: object) => ({ id: 'one', ...values }) as Entry;

it('preserves batch-only requested fields when a selected detail read omits them', () => {
  const row = entry({ pendingChangeSummary: summary, acceptanceStatus: 'old' });
  const other = entry({ id: 'two' });
  const selected = entry({ acceptanceStatus: 'new' });
  const result = mergeEntryListSelection([row, other], selected);
  expect(result[0]?.pendingChangeSummary).toEqual(summary);
  expect(result[0]?.acceptanceStatus).toBe('new');
  expect(result[1]).toBe(other);
  expect(selected).not.toHaveProperty('pendingChangeSummary');
});

it('uses refreshed empty or omitted summaries instead of stale preview data', () => {
  const selected = entry({ pendingChangeSummary: summary });
  expect(
    mergeEntryListSelection([entry({ pendingChangeSummary: [] })], selected)[0]
      ?.pendingChangeSummary,
  ).toEqual([]);
  expect(mergeEntryListSelection([entry({})], selected)[0]).not.toHaveProperty(
    'pendingChangeSummary',
  );
});

it('leaves unselected list records untouched', () => {
  const row = entry({ pendingChangeSummary: summary });
  expect(mergeEntryListSelection([row], null)[0]).toBe(row);
});

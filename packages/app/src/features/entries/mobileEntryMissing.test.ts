import { expect, it } from 'vitest';
import type { EntryResponse as Entry } from '@nennbox/contracts';
import { mobileEntryMissing } from './mobileEntryMissing.js';

const entry = (over: Record<string, unknown>) =>
  ({
    statusProjection: { dimensions: [] },
    documentProjection: { requiredCount: 0, uploadedRequiredCount: 0 },
    ...over,
  }) as unknown as Entry;
const dimension = (key: string, meaning: string) => ({ key, meaning });

it('lists nothing for a complete entry', () => {
  expect(
    mobileEntryMissing(
      entry({
        waiverReceived: true,
        statusProjection: {
          dimensions: [dimension('payment', 'done')],
        },
      }),
    ),
  ).toEqual([]);
});

it('shows payment, documents and waiver symbols in a fixed order', () => {
  const result = mobileEntryMissing(
    entry({
      waiverReceived: false,
      documentProjection: { requiredCount: 2, uploadedRequiredCount: 1 },
      statusProjection: { dimensions: [dimension('payment', 'open')] },
    }),
  );
  expect(result.map((item) => item.key)).toEqual([
    'payment',
    'documents',
    'waiver',
  ]);
  expect(result.map((item) => item.label)).toEqual([
    'Zahlung fehlt',
    'Unterlagen fehlen',
    'Haftverzicht fehlt',
  ]);
});

it('does not count the venue inspection as missing', () => {
  expect(
    mobileEntryMissing(
      entry({
        waiverReceived: true,
        statusProjection: {
          dimensions: [
            dimension('payment', 'done'),
            dimension('technical_inspection', 'open'),
          ],
        },
      }),
    ),
  ).toEqual([]);
});

it('adds one warning item that speaks every reason', () => {
  const warning = (reason: string) => ({
    ruleId: 'r',
    entryId: 'e',
    classId: 'c',
    reason,
    fields: [],
    severity: 'warning' as const,
  });
  const result = mobileEntryMissing(entry({ waiverReceived: true }), [
    warning('Doppelstarter'),
    warning('Klasse voll'),
  ]);
  expect(result).toEqual([
    {
      key: 'warning',
      label: 'Warnung: Doppelstarter; Klasse voll',
      short: 'Doppelstarter; Klasse voll',
      kind: 'warning',
    },
  ]);
});

it('uses the complete short duplicate label while preserving the accessible reason', () => {
  const [warning] = mobileEntryMissing(entry({ waiverReceived: true }), [
    {
      ruleId: 'duplicatePerson',
      entryId: 'e',
      classId: 'c',
      reason: 'Dieselbe Person ist mehrfach genannt',
      fields: [],
      severity: 'warning',
    },
  ]);
  expect(warning?.short).toBe('Mögliche Doppelnennung');
  expect(warning?.label).toBe('Warnung: Dieselbe Person ist mehrfach genannt');
});

import type { EntryResponse as Entry } from '@nennbox/contracts';
import type { ComparisonField, AppStatus } from '@nennbox/ui';
import type { DuplicateCompareCopy } from './duplicateCompareCopy.js';
const text = (value: unknown) =>
  value === null || value === undefined ? '' : String(value);
export function comparisonStatus(entry: Entry): AppStatus {
  const meaning = entry.statusProjection?.dimensions.find(
    (d) => d.key === 'entry',
  )?.meaning;
  return meaning === 'done'
    ? 'zu'
    : meaning === 'rejected'
      ? 'neg'
      : meaning === 'in_progress'
        ? 'vor'
        : meaning === 'not_relevant'
          ? 'ab'
          : 'offen';
}
export function duplicateCompareFields(
  pair: readonly [Entry, Entry],
  copy: DuplicateCompareCopy,
): ComparisonField[] {
  const values = (entry: Entry) => {
    const d = entry.adminDetails?.driver;
    const v = entry.adminDetails?.vehicle;
    return {
      name: d?.name,
      birth: d?.dateOfBirth,
      email: d?.email,
      phone: d?.phone,
      address: [
        d?.street,
        [d?.postalCode, d?.city].filter(Boolean).join(' '),
        d?.country,
      ]
        .filter(Boolean)
        .join(', '),
      vehicle: [v?.make, v?.model].filter(Boolean).join(' '),
      registration: v?.registration,
      year: v?.year,
      type: v?.vehicleType,
      displacement: v?.displacementCc,
      cylinders: v?.cylinders,
      transponder: v?.transponderNumber,
      vehiclePass: v?.vehiclePassNumber,
      owner: v?.ownerName,
      history: v?.history,
      class: [
        entry.adminDetails?.eventClass.code,
        entry.adminDetails?.eventClass.name,
      ]
        .filter(Boolean)
        .join(' · '),
      number: entry.assignedStartNumber ?? entry.requestedStartNumber,
      received: entry.createdAt,
    };
  };
  const left = values(pair[0]),
    right = values(pair[1]);
  return (Object.keys(left) as (keyof typeof left)[]).map((key) => ({
    key,
    label: copy[key],
    values: [text(left[key]), text(right[key])],
  }));
}

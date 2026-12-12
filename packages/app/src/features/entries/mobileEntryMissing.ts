import type { EntryResponse as Entry } from '@nennbox/contracts';
import type { MobileEntryMissing } from '@nennbox/ui';
import { completionStates } from './completionStates.js';
import type { EntryWarning } from './warnings/entryWarnings.js';

/**
 * What still blocks an entry, as the words after "Fehlt:", in the fixed order
 * payment, documents, waiver, warning. Inspection waits for the venue and is not "missing" yet.
 */
export function mobileEntryMissing(
  entry: Entry,
  warnings: readonly EntryWarning[] = [],
): MobileEntryMissing[] {
  const [payment, documents, , waiver] = completionStates(entry);
  return [
    ...(payment === 'missing'
      ? [{ key: 'payment', label: 'Zahlung fehlt', short: 'Startgeld' }]
      : []),
    ...(documents === 'missing'
      ? [
          {
            key: 'documents',
            label: 'Unterlagen fehlen',
            short: 'Unterlagen',
          },
        ]
      : []),
    ...(waiver === 'missing'
      ? [
          {
            key: 'waiver',
            label: 'Haftverzicht fehlt',
            short: 'Haftverzicht',
          },
        ]
      : []),
    ...(warnings.length
      ? [
          {
            key: 'warning',
            label: `Warnung: ${warnings.map((item) => item.reason).join('; ')}`,
            short: warnings
              .map((item) =>
                item.ruleId === 'duplicatePerson'
                  ? 'Mögliche Doppelnennung'
                  : item.reason,
              )
              .join('; '),
            kind: 'warning' as const,
          },
        ]
      : []),
  ];
}

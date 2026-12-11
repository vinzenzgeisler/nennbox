import type { EntryResponse as Entry } from '@nennbox/contracts';
import type { MobileEntryMissing } from '@nennbox/ui';
import { completionStates } from './completionStates.js';
import type { EntryWarning } from './warnings/entryWarnings.js';

/**
 * Symbols for what still blocks an entry, in the fixed order payment, documents,
 * waiver, warning. Inspection waits for the venue and is not "missing" yet.
 */
export function mobileEntryMissing(
  entry: Entry,
  warnings: readonly EntryWarning[] = [],
): MobileEntryMissing[] {
  const [payment, documents, , waiver] = completionStates(entry);
  return [
    ...(payment === 'missing'
      ? [{ key: 'payment', label: 'Zahlung fehlt', icon: 'payment' as const }]
      : []),
    ...(documents === 'missing'
      ? [
          {
            key: 'documents',
            label: 'Unterlagen fehlen',
            icon: 'document' as const,
          },
        ]
      : []),
    ...(waiver === 'missing'
      ? [
          {
            key: 'waiver',
            label: 'Haftverzicht fehlt',
            icon: 'approval' as const,
          },
        ]
      : []),
    ...(warnings.length
      ? [
          {
            key: 'warning',
            label: `Warnung: ${warnings.map((item) => item.reason).join('; ')}`,
            icon: 'warning' as const,
          },
        ]
      : []),
  ];
}

/** What each symbol in the phone list means, in the same order as above. */
export const mobileMissingLegend: ReadonlyArray<{
  key: string;
  icon: MobileEntryMissing['icon'];
  text: string;
}> = [
  { key: 'payment', icon: 'payment', text: 'Zahlung fehlt' },
  { key: 'documents', icon: 'document', text: 'Unterlagen fehlen' },
  { key: 'waiver', icon: 'approval', text: 'Haftverzicht fehlt' },
  { key: 'warning', icon: 'warning', text: 'Warnung zur Nennung' },
];

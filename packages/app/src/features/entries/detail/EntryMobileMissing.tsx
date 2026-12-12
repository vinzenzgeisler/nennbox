import { AppButton, MobileGlyph } from '@nennbox/ui';
import type { EntryResponse as Entry } from '@nennbox/contracts';
import { completionStates } from '../completionStates.js';
import { requestableUploads } from '../documents/documentLines.js';
import { useActionsSheet } from './EntryActionsSheetState.js';

/**
 * "Was fehlt" on the phone: only what is still open, each as a tappable row.
 * Documents and the waiver lead to the documents tab, the starting fee to the
 * Aktionen sheet. Without anything missing the list does not exist.
 */
export function EntryMobileMissing({
  entry,
  onTab,
}: {
  entry: Entry;
  onTab: (tab: string) => void;
}) {
  const [, openActions] = useActionsSheet();
  const [payment, documents, , waiver] = completionStates(entry);
  const rows = [
    ...(payment === 'missing'
      ? [
          {
            key: 'payment',
            title: 'Startgeld',
            detail: 'Noch nicht bezahlt',
            open: () => openActions(true),
          },
        ]
      : []),
    ...(documents === 'missing'
      ? [
          {
            key: 'documents',
            title: 'Unterlagen',
            detail:
              requestableUploads(entry)
                .map((line) => line.label)
                .join(', ') || 'Noch nicht vollständig',
            open: () => onTab('documents'),
          },
        ]
      : []),
    ...(waiver === 'missing'
      ? [
          {
            key: 'waiver',
            title: 'Haftverzicht',
            detail: 'Noch nicht eingegangen',
            open: () => onTab('documents'),
          },
        ]
      : []),
  ];
  if (!rows.length) return null;
  return (
    <section className="nb-mmissing" aria-labelledby="nb-mmissing-title">
      <h2 id="nb-mmissing-title" className="nb-mlabel">
        Was fehlt
      </h2>
      <ul className="nb-mgroup">
        {rows.map((row) => (
          <li key={row.key}>
            <AppButton tone="ghost" onClick={row.open}>
              <span>
                <strong>{row.title}</strong>
                <small>{row.detail}</small>
              </span>
              <MobileGlyph name="chevron" />
            </AppButton>
          </li>
        ))}
      </ul>
    </section>
  );
}

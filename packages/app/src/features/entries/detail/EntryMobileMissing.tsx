import type { ReactNode } from 'react';
import type { EntryWarning } from '../warnings/entryWarnings.js';
import { useState } from 'react';
import { AppButton, BottomSheet, MobileGlyph } from '@nennbox/ui';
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
  warnings = [],
  onOpenRelated,
  children,
  changeCount = 0,
  onWaiver,
  waiverBusy = false,
}: {
  entry: Entry;
  warnings?: EntryWarning[];
  children?: ReactNode;
  changeCount?: number;
  /** Records the waiver in one click; absent without `entry:inspect`. */
  onWaiver?: (() => void) | undefined;
  waiverBusy?: boolean;
  onOpenRelated?: ((id: string) => Promise<void>) | undefined;
  onTab: (tab: string) => void;
}) {
  const [, openActions] = useActionsSheet();
  const [review, setReview] = useState(false);
  const [payment, documents, , waiver] = completionStates(entry);
  const related =
    entry.statusProjection?.hints?.find((hint) => hint.key === 'double_starter')
      ?.relatedEntries ?? [];
  const findings = warnings.filter(
    (warning) =>
      warning.severity === 'warning' && warning.ruleId === 'duplicatePerson',
  );
  const rows = [
    ...findings.map((warning) => ({
      key: warning.ruleId,
      title: `Mögliche Doppelnennung${related.length ? ' · ' + related.map((item) => (item.startNumber ? 'Nr. ' + item.startNumber : 'Weitere Nennung')).join(', ') : ''}`,
      detail: '',
      open: () => {
        if (related.length === 1 && related[0] && onOpenRelated)
          void onOpenRelated(related[0].entryId);
        else setReview(true);
      },
    })),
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
            detail: onWaiver
              ? 'Als unterschrieben markieren'
              : 'Noch nicht eingegangen',
            open: onWaiver ?? (() => onTab('documents')),
          },
        ]
      : []),
  ];
  if (!rows.length && !changeCount) return null;
  return (
    <section className="nb-mmissing" aria-labelledby="nb-mmissing-title">
      <h2 id="nb-mmissing-title" className="nb-mlabel">
        {findings.length && !rows.some((row) => row.detail)
          ? 'Zu prüfen'
          : 'Was fehlt'}
      </h2>
      <ul className="nb-mgroup">
        {children}
        {rows.map((row) => (
          <li
            key={row.key}
            className={row.key === 'duplicatePerson' ? 'nb-mreview' : undefined}
          >
            <AppButton
              tone="ghost"
              disabled={row.key === 'waiver' && waiverBusy}
              onClick={row.open}
            >
              <span>
                <strong>{row.title}</strong>
                {row.detail && <small>{row.detail}</small>}
              </span>
              <MobileGlyph name="chevron" />
            </AppButton>
          </li>
        ))}
      </ul>
      <BottomSheet
        open={review}
        onClose={() => setReview(false)}
        title="Mögliche Doppelnennung"
        closeLabel="Schließen"
      >
        {findings.map((warning) => (
          <p key={warning.ruleId}>{warning.reason}</p>
        ))}
        {onOpenRelated &&
          related.map((item) => (
            <AppButton
              key={item.entryId}
              tone="secondary"
              onClick={() => {
                setReview(false);
                void onOpenRelated(item.entryId);
              }}
            >
              {item.startNumber ? `Nr. ${item.startNumber}` : 'Weitere Nennung'}{' '}
              öffnen
            </AppButton>
          ))}
      </BottomSheet>
    </section>
  );
}

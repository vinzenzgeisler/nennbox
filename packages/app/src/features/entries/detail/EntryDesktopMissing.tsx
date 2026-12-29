import { useState } from 'react';
import type { ReactNode } from 'react';
import type { EntryWarning } from '../warnings/entryWarnings.js';
import { AppButton, Icon, BottomSheet } from '@nennbox/ui';
import type { EntryResponse } from '@nennbox/contracts';
import { completionStates } from '../completionStates.js';
import { requestableUploads } from '../documents/documentLines.js';

export function EntryDesktopMissing({
  entry,
  onTab,
  warnings = [],
  onOpenRelated,
  children,
  changeCount = 0,
  onWaiver,
  waiverBusy = false,
}: {
  entry: EntryResponse;
  warnings?: EntryWarning[];
  children?: ReactNode;
  changeCount?: number;
  /** Records the waiver in one click; absent without `entry:inspect`. */
  onWaiver?: (() => void) | undefined;
  waiverBusy?: boolean;
  onOpenRelated?: ((id: string) => Promise<void>) | undefined;
  onTab: (tab: string) => void;
}) {
  const [review, setReview] = useState(false);
  const duplicate = warnings.find(
    (warning) =>
      warning.ruleId === 'duplicatePerson' && warning.severity === 'warning',
  );
  const related =
    entry.statusProjection?.hints?.find((hint) => hint.key === 'double_starter')
      ?.relatedEntries ?? [];
  const [payment, documents, inspection, waiver] = completionStates(entry);
  const uploads = requestableUploads(entry);
  const rows: {
    title: string;
    detail: string;
    tab: string;
    action?: () => void;
  }[] = [
    ...(documents === 'missing'
      ? uploads.length
        ? uploads.map((line) => ({
            title: line.label + ' fehlt',
            detail: 'Unterlagen prüfen',
            tab: 'documents',
          }))
        : [
            {
              title: 'Unterlagen fehlen',
              detail: 'Unterlagen prüfen',
              tab: 'documents',
            },
          ]
      : []),
    ...(waiver === 'missing'
      ? [
          {
            title: 'Haftverzicht fehlt',
            detail: onWaiver
              ? 'Als unterschrieben markieren'
              : 'Noch nicht eingegangen',
            tab: 'documents',
            ...(onWaiver ? { action: onWaiver } : {}),
          },
        ]
      : []),
    ...(payment === 'missing'
      ? [
          {
            title: 'Startgeld fehlt',
            detail: 'Noch nicht bezahlt',
            tab: 'documents',
          },
        ]
      : []),
    ...(inspection === 'missing'
      ? [{ title: 'Abnahme fehlt', detail: 'Abnahme prüfen', tab: 'documents' }]
      : []),
  ];
  if (!rows.length && !duplicate && !changeCount) return null;
  return (
    <section className="nb-entry-desktop-missing" aria-label="Was fehlt">
      <h2>Was fehlt</h2>
      <ul>
        {children}
        {duplicate && (
          <li>
            <AppButton
              tone="ghost"
              onClick={() => {
                if (related.length === 1 && related[0] && onOpenRelated)
                  void onOpenRelated(related[0].entryId);
                else setReview(true);
              }}
            >
              <Icon name="warning" />
              <span>
                <strong>
                  Mögliche Doppelnennung
                  {related.length
                    ? ' · ' +
                      related
                        .map((item) =>
                          item.startNumber
                            ? 'Nr. ' + item.startNumber
                            : 'Weitere Nennung',
                        )
                        .join(', ')
                    : ''}
                </strong>
              </span>
              <Icon name="next" />
            </AppButton>
          </li>
        )}
        {rows.map((row) => (
          <li key={row.title}>
            <AppButton
              tone="ghost"
              disabled={Boolean(row.action) && waiverBusy}
              onClick={() => (row.action ? row.action() : onTab(row.tab))}
            >
              <Icon name={row.action ? 'approval' : 'document'} />
              <span>
                <strong>{row.title}</strong>
                <small>{row.detail}</small>
              </span>
              {!row.action && <Icon name="next" />}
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
        <p>{duplicate?.reason}</p>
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
              {item.startNumber ? 'Nr. ' + item.startNumber : 'Weitere Nennung'}{' '}
              öffnen
            </AppButton>
          ))}
      </BottomSheet>
    </section>
  );
}

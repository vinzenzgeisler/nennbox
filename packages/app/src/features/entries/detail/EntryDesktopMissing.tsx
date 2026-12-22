import { AppButton, Icon } from '@nennbox/ui';
import type { EntryResponse } from '@nennbox/contracts';
import { completionStates } from '../completionStates.js';
import { requestableUploads } from '../documents/documentLines.js';

export function EntryDesktopMissing({
  entry,
  onTab,
}: {
  entry: EntryResponse;
  onTab: (tab: string) => void;
}) {
  const [payment, documents, inspection, waiver] = completionStates(entry);
  const uploads = requestableUploads(entry);
  const rows = [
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
            detail: 'Noch nicht eingegangen',
            tab: 'documents',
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
  if (!rows.length) return null;
  return (
    <section className="nb-entry-desktop-missing" aria-label="Was fehlt">
      <h2>Was fehlt</h2>
      <ul>
        {rows.map((row) => (
          <li key={row.title}>
            <AppButton tone="ghost" onClick={() => onTab(row.tab)}>
              <Icon name="document" />
              <span>
                <strong>{row.title}</strong>
                <small>{row.detail}</small>
              </span>
              <Icon name="next" />
            </AppButton>
          </li>
        ))}
      </ul>
    </section>
  );
}

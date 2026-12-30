import { EntryWarnings } from '../warnings/EntryWarnings.js';
import type { EntryWarning } from '../warnings/entryWarnings.js';
import { EntryHistorySection } from './EntryHistorySection.js';
import type { TimelineItem } from './entryDetailModel.js';
import { EntryRecentNote } from './EntryRecentNote.js';
import { numberWish } from '../entryStartNumber.js';
import { EntryDataHints } from '../EntryDataHints.js';
import { useState } from 'react';
import { AppButton, AppNotice, Textarea } from '@nennbox/ui';
import type { EntryResponse as Entry } from '@nennbox/contracts';
import type { Outcome } from '../AdminEntriesModel.js';
import {
  EntryNumberEditor,
  EntryAmountEditor,
  type PropertyEditorProps,
} from './EntryPropertyEditors.js';
export function EntryProperties({
  entry,
  warnings,
  recent = [],
  busy,
  saveNote,
  numberRequest,
  onUpdated,
  performAdminAction,
  onSaved,
  onPayments,
  onOpenRelated,
}: PropertyEditorProps & {
  entry: Entry;
  warnings?: EntryWarning[] | undefined;
  recent?: TimelineItem[];
  busy: boolean;
  saveNote: (text: string) => Promise<Outcome>;

  onOpenRelated?: ((id: string) => Promise<void>) | undefined;
}) {
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const invoice = entry.adminDetails?.invoice;
  const hasHints = Boolean(
    numberWish(entry) ||
    entry.statusProjection?.hints.some((hint) => hint.present),
  );
  return (
    <>
      <section className="nb-entry-properties">
        <h2>Eigenschaften</h2>
        <dl>
          <dt>Startnummer</dt>
          <dd>
            <EntryNumberEditor
              entry={entry}
              busy={busy}
              numberRequest={numberRequest}
              onUpdated={onUpdated}
              performAdminAction={performAdminAction}
              onSaved={onSaved}
            />
            <EntryWarnings warnings={warnings} fields={['startNumber']} />
          </dd>
          <dt>Eingang</dt>
          <dd>
            {new Intl.DateTimeFormat('de-DE', {
              day: 'numeric',
              month: 'short',
              hour: '2-digit',
              minute: '2-digit',
              timeZone: 'Europe/Berlin',
            }).format(new Date(entry.createdAt))}
          </dd>
          <dt>Startgeld</dt>
          <dd>
            <EntryAmountEditor
              entry={entry}
              busy={busy}
              onUpdated={onUpdated}
              performAdminAction={performAdminAction}
              onPayments={onPayments}
            />
          </dd>
          <dt>Status</dt>
          <dd>
            {entry.statusProjection?.dimensions.find(
              (item) => item.key === 'payment',
            )?.label.de ?? '—'}
          </dd>
          {invoice?.paidAt && (
            <>
              <dt>Bezahlt am</dt>
              <dd>
                <time dateTime={invoice.paidAt}>
                  {new Intl.DateTimeFormat('de-DE', {
                    day: 'numeric',
                    month: 'short',
                    year: 'numeric',
                    hour: '2-digit',
                    minute: '2-digit',
                    timeZone: 'Europe/Berlin',
                  }).format(new Date(invoice.paidAt))}
                </time>
              </dd>
            </>
          )}
          {hasHints && (
            <>
              <dt>Hinweise</dt>
              <dd>
                <EntryDataHints
                  entry={entry}
                  onOpenRelated={onOpenRelated}
                  busy={busy}
                />
              </dd>
            </>
          )}
        </dl>
      </section>
      <EntryHistorySection title="Zuletzt" items={recent.slice(0, 3)} />
      <EntryRecentNote entry={entry} />
      {entry.availableActions?.includes('note:internal') && (
        <form
          className="nb-entry-note"
          onSubmit={(event) => {
            event.preventDefault();
            void saveNote(note.trim()).then((result) => {
              if (result.ok) {
                setNote('');
                setError('');
              } else setError(result.message);
            });
          }}
        >
          <h2 id="entry-internal-note-title">Interne Notiz</h2>
          <Textarea
            label="Interne Notiz"
            aria-labelledby="entry-internal-note-title"
            rows={3}
            maxLength={4000}
            placeholder="Nur für das Nennbüro sichtbar"
            value={note}
            onChange={(event) => setNote(event.target.value)}
          />
          {error && <AppNotice tone="error">{error}</AppNotice>}
          <AppButton disabled={busy || !note.trim()} type="submit">
            Speichern
          </AppButton>
        </form>
      )}
    </>
  );
}

import { Button, EmptyState } from '@nennbox/ui';
import type { Dispatch, SetStateAction } from 'react';
import { initialQuery, type EntryQuery } from './AdminEntriesModel.js';
export function EntryListEmpty({
  onReset,
  title = 'Keine Nennungen für diese Filter.',
}: {
  onReset: () => void;
  title?: string;
}) {
  return (
    <EmptyState
      title={title}
      description="Sobald eine passende Nennung eingeht, erscheint sie hier. Prüfe bei Bedarf die gewählten Filter."
      action={
        <Button variant="secondary" onClick={onReset}>
          Filter zurücksetzen
        </Button>
      }
    />
  );
}

export function EntryListEmptyRow({
  pageOnly,
  setDraft,
  onReset,
}: {
  pageOnly: boolean;
  setDraft: Dispatch<SetStateAction<EntryQuery>>;
  onReset: () => void;
}) {
  return (
    <tr>
      <td colSpan={6}>
        <EntryListEmpty
          title={
            pageOnly
              ? 'Keine Nennungen für diese Filter auf dieser Seite.'
              : 'Keine Nennungen für diese Filter.'
          }
          onReset={() => {
            setDraft((current) => ({
              ...initialQuery,
              sort: current.sort,
              direction: current.direction,
            }));
            onReset();
          }}
        />
      </td>
    </tr>
  );
}

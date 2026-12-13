import { useState } from 'react';
import type { EntryResponse as Entry } from '@nennbox/contracts';
import { AppButton, AppEmptyState, AppNotice } from '@nennbox/ui';
import { EntryChangeRequests } from './detail/EntryChangeRequests.js';

/** A paginated office approval queue using the same decisions as the detail. */
export function EntryChangeApprovals({
  items,
  busy,
  onOpen,
}: {
  items: Entry[];
  busy: boolean;
  onOpen: (id: string) => Promise<void>;
}) {
  const [error, setError] = useState('');
  async function open(id: string) {
    setError('');
    try {
      await onOpen(id);
    } catch {
      setError(
        'Die Nennung konnte nicht geöffnet werden. Bitte erneut versuchen.',
      );
    }
  }
  return (
    <section aria-label="Änderungswünsche freigeben">
      <AppNotice>
        Bis zur Freigabe gelten die bisherigen Angaben. Jede Änderung wird
        einzeln geprüft; eine Ablehnung benötigt eine Begründung.
      </AppNotice>
      {error && <AppNotice tone="error">{error}</AppNotice>}
      {!items.length && (
        <AppEmptyState
          title="Keine Änderungswünsche"
          description="Für diese Filter stehen keine Freigaben aus."
        />
      )}
      {items.map((entry) => (
        <section
          key={entry.id}
          aria-label={`Freigaben: ${entry.adminDetails?.driver.name ?? entry.id}`}
        >
          <h3>{entry.adminDetails?.driver.name ?? 'Nennung'}</h3>
          <AppButton tone="ghost" onClick={() => void open(entry.id)}>
            Nennung öffnen
          </AppButton>
          <EntryChangeRequests
            entry={entry}
            busy={busy}
            onUpdated={() => undefined}
          />
        </section>
      ))}
    </section>
  );
}

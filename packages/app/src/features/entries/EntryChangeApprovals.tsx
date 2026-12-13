import type { ReactNode } from 'react';
import { AppEmptyState, AppNotice } from '@nennbox/ui';

/** The queue uses the normal list rows; decisions live in the entry detail. */
export function EntryChangeApprovals({
  empty,
  children,
}: {
  empty: boolean;
  children: ReactNode;
}) {
  return (
    <section
      className="nb-entry-approvals"
      aria-label="Änderungswünsche freigeben"
    >
      <AppNotice>
        Bis zur Freigabe gelten die bisherigen Angaben. Jede Änderung wird
        einzeln geprüft; eine Ablehnung benötigt eine Begründung.
      </AppNotice>
      {empty ? (
        <AppEmptyState
          title="Keine offenen Änderungswünsche."
          description="Für diese Filter stehen keine Freigaben aus."
        />
      ) : (
        children
      )}
    </section>
  );
}

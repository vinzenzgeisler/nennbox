import { useEntryChangesRefresh } from './useEntryChangesRefresh.js';
import type { Dispatch, ReactNode, SetStateAction } from 'react';
import { ListWaiverReceipts, type WaiverScope } from './ListWaiverReceipts.js';

/** Reuse the shell title; retain a local heading when the shell has none. */
export function AdminEntriesRegion({
  shared,
  detailOpen,
  setRefreshRevision,
  showNotice,
  setActionError,
  children,
}: {
  shared: boolean;
  detailOpen: boolean;
  /** Where list, menu, bulk and "Was fehlt" record the paper waiver. */
  setRefreshRevision: Dispatch<SetStateAction<number>>;
  showNotice: WaiverScope['notify'];
  setActionError: WaiverScope['fail'];
  children: ReactNode;
}) {
  useEntryChangesRefresh(setRefreshRevision);
  const hasShellHeading = shared && !detailOpen;
  return (
    <ListWaiverReceipts
      refresh={() => setRefreshRevision((value) => value + 1)}
      notify={showNotice}
      fail={setActionError}
    >
      <section
        className="admin-entries"
        aria-labelledby={
          hasShellHeading ? 'admin-page-title' : 'admin-entries-title'
        }
      >
        {!hasShellHeading && (
          <h2
            id="admin-entries-title"
            className={shared ? 'nb-visually-hidden' : undefined}
          >
            Nennungen
          </h2>
        )}
        {children}
      </section>
    </ListWaiverReceipts>
  );
}

import type { ReactNode } from 'react';

/** Reuse the shell title; retain a local heading when the shell has none. */
export function AdminEntriesRegion({
  shared,
  detailOpen,
  children,
}: {
  shared: boolean;
  detailOpen: boolean;
  children: ReactNode;
}) {
  const hasShellHeading = shared && !detailOpen;
  return (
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
  );
}

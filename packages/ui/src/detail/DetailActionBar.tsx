import React from 'react';

/**
 * Bottom bar of a phone detail page: the main action and the entry to all
 * others sit in the thumb zone, just above the tab bar. Children are buttons.
 */
export function DetailActionBar({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <section className="nb-detail-action-bar" aria-label={label}>
      {children}
    </section>
  );
}

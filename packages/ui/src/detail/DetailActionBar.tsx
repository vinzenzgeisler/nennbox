import React from 'react';

/**
 * Bottom bar of a phone page: the main action and the entry to all others sit
 * in the thumb zone. On a detail page (`edge`) it replaces the floating
 * navigation and sits at the bottom edge; elsewhere it floats above it.
 * Children are buttons.
 */
export function DetailActionBar({
  label,
  edge = false,
  children,
}: {
  label: string;
  /** Detail page: the bar takes the place of the floating navigation. */
  edge?: boolean;
  children: React.ReactNode;
}) {
  return (
    <section
      className="nb-detail-action-bar"
      aria-label={label}
      {...(edge ? { 'data-edge': '' } : {})}
    >
      {children}
    </section>
  );
}

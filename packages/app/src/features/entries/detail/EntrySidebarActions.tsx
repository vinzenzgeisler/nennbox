import type { ComponentProps } from 'react';
import { EntryActionRail } from './EntryActionRail.js';

/** Desktop sidebar group "Aktionen"; phones use the bottom bar instead. */
export function EntrySidebarActions(
  props: ComponentProps<typeof EntryActionRail>,
) {
  return (
    <section className="nb-entry-sidebar-actions" aria-label="Aktionen">
      <h2>Aktionen</h2>
      <EntryActionRail hidePrimary {...props} />
    </section>
  );
}

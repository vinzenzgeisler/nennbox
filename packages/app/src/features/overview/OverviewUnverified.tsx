import type { EventOverview } from '@nennbox/contracts';
import { AppButton } from '@nennbox/ui';
import {
  warningFilters,
  warningText,
  type EntryFilters,
} from './overviewModel.js';
import './overview.css';

/**
 * Entries without a confirmed e-mail address. Not a task of the workbasket (the engine has no
 * rule for it), so it stays a plain hint next to the figures instead of a second task list.
 */
export function OverviewUnverified({
  eventId,
  warnings,
  onOpenEntries,
}: {
  eventId: string;
  warnings: EventOverview['warnings'];
  onOpenEntries: (filters: EntryFilters) => void;
}) {
  if (warnings.length === 0) return null;
  return (
    <section aria-label="Hinweise">
      {warnings.map((warning) => {
        const filters = warningFilters(warning, eventId);
        return (
          <p key={warning.type} className="nb-overview-hint">
            <span>{warningText(warning)}</span>
            {filters && (
              <AppButton tone="ghost" onClick={() => onOpenEntries(filters)}>
                Nennungen anzeigen
              </AppButton>
            )}
          </p>
        );
      })}
    </section>
  );
}

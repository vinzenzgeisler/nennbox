import type { ReactNode } from 'react';
import type { overviewApi } from './overviewApi.js';
import { AppButton, MobileGlyph, MobileRow } from '@nennbox/ui';
import { OverviewClasses } from './OverviewClasses.js';
import { OverviewFigures } from './OverviewFigures.js';
import type { EntryFilters } from './overviewModel.js';
import { useAnalysisNavigation } from './useAnalysisNavigation.js';

/** Today's tasks stay short; the existing figures remain one tap away. */
export function CompactOverviewAnalysis({
  overview,
  eventId,
  onOpenEntries,
  onOpenSettings,
  children,
}: {
  overview: Awaited<ReturnType<typeof overviewApi.load>>;
  eventId: string;
  onOpenEntries: (filters: EntryFilters) => void;
  onOpenSettings?: (() => void) | undefined;
  children?: ReactNode;
}) {
  const analysis = useAnalysisNavigation('overviewAnalysis', eventId);
  if (!analysis.open)
    return (
      <>
        {children}
        <ul className="nb-mrows nb-mgroup" aria-label="Übersicht auswerten">
          <MobileRow
            title="Auswertung"
            detail="Klassenbelegung und Kennzahlen"
            value={<MobileGlyph name="chevron" className="nb-mrow-chevron" />}
            onOpen={analysis.show}
          />
        </ul>
      </>
    );
  return (
    <div className="nb-app-stack">
      {!analysis.hasShellHeader && (
        <>
          <AppButton tone="ghost" onClick={analysis.back}>
            Zurück zur Übersicht
          </AppButton>
          <h2>Auswertung</h2>
        </>
      )}
      <div className="nb-mgroup">
        <OverviewFigures
          overview={overview}
          eventId={eventId}
          onOpenEntries={onOpenEntries}
          onOpenSettings={onOpenSettings}
        />
      </div>
      <div className="nb-mgroup">
        <OverviewClasses
          classes={overview.classes}
          currency={overview.money.currency}
          statuses={overview.statuses}
          workflowStatuses={overview.workflowStatuses}
          onOpenEntries={onOpenEntries}
        />
      </div>
    </div>
  );
}

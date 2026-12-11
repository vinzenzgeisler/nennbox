import type { EventOverview } from '@nennbox/contracts';
import { PhaseBar } from '@nennbox/ui';
import { milestoneText, phaseIndex, phaseSteps } from './overviewModel.js';

/** Where the event stands, and the next date that matters. */
export function OverviewPhase({ phase }: { phase: EventOverview['phase'] }) {
  return (
    <PhaseBar
      label="Phasen der Veranstaltung"
      phases={phaseSteps}
      current={phaseIndex(phase.key)}
      doneLabel="abgeschlossen"
      milestone={milestoneText(phase.milestone)}
      positionText={`Phase ${phaseIndex(phase.key) + 1} von ${phaseSteps.length}: ${phaseSteps[phaseIndex(phase.key)]?.label ?? ''}`}
    />
  );
}

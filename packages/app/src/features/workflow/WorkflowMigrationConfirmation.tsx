import { AppButton, AppSection, AppSelect, AppNotice } from '@nennbox/ui';
import type { Workflow } from './AdminWorkflow.js';

export type MigrationPlan = {
  expectedRevisionId: string;
  affectedEntries: number;
  fingerprint: string;
  statuses: {
    revisionId: string;
    statusId: string;
    category: string;
    count: number;
    targetStatusId: string;
  }[];
  errors: string[];
};
export function WorkflowMigrationConfirmation({
  plan,
  workflow,
  mapping,
  changeMapping,
  confirm,
  busy,
}: {
  plan: MigrationPlan;
  workflow: Workflow;
  mapping: Record<string, string>;
  changeMapping: (mapping: Record<string, string>) => void;
  confirm: () => Promise<void>;
  busy: boolean;
}) {
  return (
    <AppSection
      title="Umstellung bestätigen"
      description="Alle bestehenden Nennungen werden auf diese Version umgestellt. Die Status bleiben fachlich gleich; jede Änderung wird protokolliert."
    >
      <p>{plan.affectedEntries} Nennungen betroffen.</p>
      {plan.statuses.map((group) => (
        <div key={group.revisionId + group.statusId}>
          <p>
            {group.statusId}: {group.count} Nennungen
          </p>
          <AppSelect
            label={'Zielstatus für ' + group.statusId}
            value={mapping[group.statusId] ?? group.statusId}
            onChange={(event) =>
              changeMapping({
                ...mapping,
                [group.statusId]: event.target.value,
              })
            }
          >
            <option value="">Bitte zuordnen</option>
            {workflow.statuses
              .filter((s) => s.category === group.category)
              .map((status) => (
                <option
                  key={status.id ?? status.key}
                  value={status.id ?? status.key}
                >
                  {status.labels.de}
                </option>
              ))}
          </AppSelect>
        </div>
      ))}
      {plan.errors.length > 0 && (
        <AppNotice tone="error">{plan.errors.join(' · ')}</AppNotice>
      )}
      <AppButton
        tone="primary"
        disabled={busy || plan.errors.length > 0}
        onClick={() => void confirm()}
      >
        Umstellung bestätigen und aktivieren
      </AppButton>
    </AppSection>
  );
}

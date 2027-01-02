import { useId, useState, type CSSProperties } from 'react';
import {
  AppButton,
  AppGrid,
  AppSection,
  AppSelect,
  AppTextInput,
  AppEditorRow,
  AppWorkflowPill,
} from '@nennbox/ui';
import { WorkflowRemoveButton } from './WorkflowRemoveButton.js';
import type { Status, Workflow } from './AdminWorkflow.js';

const categories = [
  [
    'pending',
    'Platz bleibt reserviert (Offen)',
    'Der Klassenplatz bleibt während der Prüfung reserviert.',
  ],
  [
    'accepted',
    'Platz ist bestätigt (Zugelassen)',
    'Der Klassenplatz ist bestätigt; die Startnummer richtet sich nach den Nummernregeln.',
  ],
  [
    'rejected',
    'Platz wird frei (Abgelehnt)',
    'Die Nennung belegt keinen Klassenplatz mehr; die Warteliste kann nachrücken.',
  ],
  [
    'waitlisted',
    'Wartet auf einen freien Platz (Warteliste)',
    'Die Nennung wartet auf einen freien Klassenplatz; nur ein laufendes Angebot reserviert einen Platz.',
  ],
  [
    'withdrawn',
    'Platz wird frei (Zurückgezogen)',
    'Die abgesagte Nennung belegt keinen Klassenplatz mehr; die Warteliste kann nachrücken.',
  ],
] as const;

export function WorkflowStatusesEditor({
  workflow,
  updateStatus,
  updateWorkflow,
}: {
  workflow: Workflow;
  updateStatus: (index: number, patch: Partial<Status>) => void;
  updateWorkflow: (workflow: Workflow) => void;
}) {
  const hintId = useId();
  const [expanded, setExpanded] = useState<number | null>(null);
  return (
    <AppSection
      title="Nennungsstatus"
      description="Wähle links einen Status. Rechts legst du fest, welchen Namen Teilnehmende sehen und was mit dem Platz passiert. Für die meisten Vereine reicht die Vorlage."
    >
      <div
        className="nb-workflow-steps"
        style={
          {
            '--workflow-rows': Math.max(1, workflow.statuses.length),
          } as CSSProperties
        }
      >
        <div className="nb-app-editor-list">
          {workflow.statuses.map((status, index) => (
            <AppEditorRow
              key={status.id ?? status.key}
              label={'Status ' + (index + 1) + ' bearbeiten'}
              preview={
                <AppWorkflowPill
                  label={status.labels.de || status.key}
                  color={status.color}
                />
              }
              description={
                categories.find(([value]) => value === status.category)?.[1] ??
                ''
              }
              open={expanded === index}
              onToggle={() => setExpanded(expanded === index ? null : index)}
            >
              <h3>{status.labels.de || status.key}</h3>
              <p>
                Dieser Name erscheint beim Nennbüro und bei den Teilnehmenden.
                Meist genügt es, die Bezeichnung anzupassen.
              </p>
              <AppGrid>
                <AppTextInput
                  label="Deutsche Bezeichnung"
                  aria-label={'Status ' + (index + 1) + ' Bezeichnung'}
                  value={status.labels.de}
                  onChange={(event) =>
                    updateStatus(index, {
                      labels: { ...status.labels, de: event.target.value },
                    })
                  }
                />
                <AppTextInput
                  label="Englische Bezeichnung"
                  aria-label={
                    'Status ' + (index + 1) + ' englische Bezeichnung'
                  }
                  value={status.labels.en}
                  onChange={(event) =>
                    updateStatus(index, {
                      labels: { ...status.labels, en: event.target.value },
                    })
                  }
                />
                <AppTextInput
                  label="Statusfarbe"
                  aria-label={'Status ' + (index + 1) + ' Farbe'}
                  type="color"
                  value={
                    /^#[0-9a-f]{6}$/i.test(status.color)
                      ? status.color
                      : '#000000'
                  }
                  onChange={(event) =>
                    updateStatus(index, { color: event.target.value })
                  }
                />
                <div>
                  <AppSelect
                    label="Was passiert mit dem Platz?"
                    aria-label={
                      'Status ' + (index + 1) + ': Was passiert mit dem Platz?'
                    }
                    aria-describedby={hintId + '-' + index}
                    value={status.category}
                    onChange={(event) =>
                      updateStatus(index, { category: event.target.value })
                    }
                  >
                    {categories.map(([value, label]) => (
                      <option key={value} value={value}>
                        {label}
                      </option>
                    ))}
                  </AppSelect>
                  <p id={hintId + '-' + index}>
                    {
                      categories.find(
                        ([value]) => value === status.category,
                      )?.[2]
                    }{' '}
                    Startnummern und Nachrücken folgen den Einstellungen unter
                    Nummern und Warteliste. Mails legst du über die Mail-Vorlage
                    und den Übergang fest.
                  </p>
                </div>
                <AppSelect
                  label="Mail-Vorlage bei diesem Status"
                  aria-label={'Status ' + (index + 1) + ' Mail-Vorlage'}
                  value={status.notificationTemplate ?? ''}
                  onChange={(event) =>
                    updateStatus(index, {
                      notificationTemplate:
                        (event.target
                          .value as Status['notificationTemplate']) ||
                        undefined,
                    })
                  }
                >
                  <option value="">Standard des Übergangs</option>
                  <option value="accepted">Zulassung</option>
                  <option value="rejected">Ablehnung</option>
                </AppSelect>
              </AppGrid>
              <details>
                <summary>Erweiterte Einstellungen</summary>{' '}
                <AppTextInput
                  label="Interner Schlüssel"
                  aria-label={'Status ' + (index + 1) + ' Schlüssel'}
                  value={status.key}
                  onChange={(event) =>
                    updateStatus(index, { key: event.target.value })
                  }
                />
              </details>
              <WorkflowRemoveButton
                confirmation={{
                  title: 'Status entfernen?',
                  message:
                    'Der Status und alle zugehörigen Übergänge werden entfernt.',
                  reasonLabel: 'Grund',
                  cancelLabel: 'Abbrechen',
                  confirmLabel: 'Status entfernen',
                  closeLabel: 'Dialog schließen',
                }}
                onConfirm={() => {
                  setExpanded(null);
                  updateWorkflow({
                    ...workflow,
                    statuses: workflow.statuses.filter((_, i) => i !== index),
                    transitions: workflow.transitions.filter(
                      (edge) =>
                        edge.from !== (status.id ?? status.key) &&
                        edge.to !== (status.id ?? status.key),
                    ),
                  });
                }}
              >
                Status entfernen
              </WorkflowRemoveButton>
            </AppEditorRow>
          ))}
        </div>
      </div>
      <p>
        Neue Status starten mit „Platz bleibt reserviert (Offen)“ für die
        Prüfung der Nennung. Passe die Auswahl bei Bedarf an.
      </p>
      <AppButton
        onClick={() => {
          setExpanded(workflow.statuses.length);
          updateWorkflow({
            ...workflow,
            statuses: [
              ...workflow.statuses,
              {
                id: 'status_' + crypto.randomUUID(),
                key: 'status_' + (workflow.statuses.length + 1),
                labels: { en: 'Under review', de: 'In Prüfung' },
                color: '#64748b',
                category: 'pending',
              },
            ],
          });
        }}
      >
        Status hinzufügen
      </AppButton>
    </AppSection>
  );
}

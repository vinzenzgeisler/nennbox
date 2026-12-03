import { AppButton, AppGrid, AppSection } from '@nennbox/ui';
import type { Workflow, Status } from './AdminWorkflow.js';

const status = (
  key: string,
  de: string,
  en: string,
  category: string,
  color: string,
  meaning: string,
): Status => ({ id: key, key, labels: { de, en }, category, color, meaning });

export const workflowTemplates = [
  {
    key: 'simple',
    title: 'Einfacher Ablauf',
    description: 'Das Nennbüro entscheidet direkt über die Zulassung.',
    path: 'Eingang → Zugelassen oder Abgelehnt',
  },
  {
    key: 'selection',
    title: 'Mit Vorauswahl',
    description: 'Erst prüfen, dann auswählen – zum Beispiel beim Bergrennen.',
    path: 'Eingang → In Prüfung → Zugelassen oder Abgelehnt',
  },
  {
    key: 'waitlist',
    title: 'Mit Warteliste',
    description:
      'Interessierte warten auf einen freien Platz und können nachrücken.',
    path: 'Eingang → Warteliste → Zugelassen oder Abgelehnt',
  },
] as const;

export function templateWorkflow(template: string): Workflow {
  const statuses = [
    status('pending', 'Eingang', 'Received', 'pending', '#64748b', 'new'),
    ...(template === 'selection'
      ? [
          status(
            'review',
            'In Prüfung',
            'Under review',
            'pending',
            '#a16207',
            'in_progress',
          ),
        ]
      : []),
    ...(template === 'waitlist'
      ? [
          status(
            'waitlisted',
            'Warteliste',
            'Waitlisted',
            'waitlisted',
            '#a16207',
            'in_progress',
          ),
        ]
      : []),
    status('accepted', 'Zugelassen', 'Accepted', 'accepted', '#15803d', 'done'),
    status(
      'rejected',
      'Abgelehnt',
      'Rejected',
      'rejected',
      '#b91c1c',
      'rejected',
    ),
    status(
      'withdrawn',
      'Abgesagt',
      'Withdrawn',
      'withdrawn',
      '#475569',
      'not_relevant',
    ),
  ];
  const decision = template === 'selection' ? 'review' : 'pending';
  return {
    version: 1,
    statuses,
    transitions: [
      ...(template === 'selection'
        ? [{ from: 'pending', to: 'review', reasonRequired: false }]
        : []),
      ...[
        'accepted',
        'rejected',
        ...(template === 'waitlist' ? ['waitlisted'] : []),
      ].map((to) => ({
        from: decision,
        to,
        reasonRequired: to === 'rejected',
      })),
      ...(template === 'waitlist'
        ? ['accepted', 'rejected'].map((to) => ({
            from: 'waitlisted',
            to,
            reasonRequired: to === 'rejected',
          }))
        : []),
      ...statuses
        .filter((s) => s.key !== 'withdrawn')
        .map((s) => ({ from: s.key, to: 'withdrawn', reasonRequired: true })),
    ],
  };
}

export function WorkflowTemplates({
  onSelect,
}: {
  onSelect: (workflow: Workflow) => void;
}) {
  return (
    <AppSection
      title="Wie läuft eine Nennung bei euch ab?"
      description="Wähle ein Muster und passe es danach an. Erst die Aktivierung ändert den veröffentlichten Ablauf."
    >
      <AppGrid>
        {workflowTemplates.map((template) => (
          <AppSection
            key={template.key}
            title={template.title}
            description={template.description}
          >
            <p>{template.path}</p>
            <AppButton onClick={() => onSelect(templateWorkflow(template.key))}>
              {template.title} verwenden
            </AppButton>
          </AppSection>
        ))}
      </AppGrid>
      <p>
        Die Vorlage ersetzt nur deinen Entwurf. Zahlung, Unterlagen und
        E-Mail-Bestätigung bleiben eigenständige Bereiche.
      </p>
    </AppSection>
  );
}

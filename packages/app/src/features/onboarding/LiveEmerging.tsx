import { EmergingList, type EmergingGroup } from '@nennbox/ui';
import type { SetupDraft } from '../event-setup/eventSetupApi.js';
import type { LivePayments } from './liveDraft.js';

export function LiveEmerging({
  draft,
  payments,
}: {
  draft: SetupDraft;
  payments: LivePayments;
}) {
  const values = [
    ['name', 'Veranstaltung', draft.name],
    ['start', 'Beginn', draft.startsOn],
    ['end', 'Ende', draft.endsOn],
    ['opens', 'Nennbeginn', draft.registrationOpensAt ?? ''],
    ['closes', 'Nennschluss', draft.registrationClosesAt ?? ''],
    [
      'classes',
      'Klassen',
      draft.classes
        .map((item) => item.name)
        .filter(Boolean)
        .join(', '),
    ],
    [
      'prices',
      'Startgeld',
      draft.classes
        .filter((item) => item.name && item.fee)
        .map((item) => item.fee + ' €')
        .join(', '),
    ],
    [
      'payment',
      'Zahlung',
      [
        payments.bankTransfer && 'Überweisung',
        payments.onlineEnabled && 'Online (Stripe)',
        'Bar/Karte vor Ort',
      ]
        .filter(Boolean)
        .join(', '),
    ],
  ];
  const groups: EmergingGroup[] = [
    {
      id: 'event',
      title: 'Eure Veranstaltung',
      rows: values.map(([id, label, value]) => ({
        kind: 'fact',
        id: id!,
        label: label!,
        value: value || null,
        signature: value ?? '',
      })),
    },
  ];
  return (
    <EmergingList
      title="Das entsteht"
      openLabel="noch offen"
      groups={groups}
      footnote="Die Veranstaltung bleibt ein Entwurf. Alle Einstellungen lassen sich danach ändern."
      closeLabel="Schließen"
    />
  );
}

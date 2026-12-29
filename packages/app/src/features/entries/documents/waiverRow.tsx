import { AppButton } from '@nennbox/ui';
import type { EntryResponse as Entry } from '@nennbox/contracts';
import { DocumentStatusPill } from './DocumentStatusPill.js';

type Dimension = NonNullable<Entry['statusProjection']>['dimensions'][number];

const SIGNED = ['f_signed', 'bf_signed'];
/** Plain wording instead of the configured short labels such as "F · Unterschrieben". */
const LABELS: Record<string, string> = {
  f_pending: 'Ausstehend',
  f_signed: 'Unterschrieben',
  bf_signed: 'Beifahrer unterschrieben',
};

/** The driver's waiver as one ordinary row of the document list. */
export function waiverRow(
  item: Dimension,
  receipt?: { busy: boolean; change: (received: boolean) => void } | undefined,
) {
  const signed = SIGNED.includes(item.value);
  return {
    id: item.key,
    label: 'Haftverzicht Fahrer',
    emphasis: item.meaning === 'missing',
    status: (
      <DocumentStatusPill
        status={item.meaning}
        label={LABELS[item.value] ?? item.label.de}
      />
    ),
    action: receipt ? (
      signed ? (
        <AppButton
          tone="ghost"
          disabled={receipt.busy}
          onClick={() => receipt.change(false)}
        >
          Unterschrift zurücknehmen
        </AppButton>
      ) : (
        <AppButton
          tone="secondary"
          disabled={receipt.busy}
          onClick={() => receipt.change(true)}
        >
          Als unterschrieben markieren
        </AppButton>
      )
    ) : undefined,
  };
}

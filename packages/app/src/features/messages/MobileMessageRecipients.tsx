import { useState } from 'react';
import {
  AppButton,
  BottomSheet,
  FilterChips,
  type FilterChip,
} from '@nennbox/ui';
import type { MessageRecipientFilter } from '@nennbox/contracts';
import { MessageRecipients } from './MessageRecipients.js';

type RecipientProps = Parameters<typeof MessageRecipients>[0];

function activeCount(filter: MessageRecipientFilter): number {
  return (
    filter.classIds.length +
    filter.entryStatusIds.length +
    filter.entryIds.length +
    filter.additionalAddresses.length +
    (filter.emailVerified === undefined ? 0 : 1) +
    (filter.payment === 'any' ? 0 : 1)
  );
}

/** Phone: the recipient filters live in a sheet; the page only shows the count and a chip to open it. */
export function MobileMessageRecipients(props: RecipientProps) {
  const [open, setOpen] = useState(false);
  const active = activeCount(props.filter);
  const count = props.loading
    ? 'wird ermittelt …'
    : props.error
      ? 'nicht verfügbar'
      : String(props.selection.count);
  const chips: FilterChip[] = [
    {
      id: 'recipients',
      label: `Empfänger: ${count}${active ? ` · ${active} Filter` : ''}`,
      haspopup: true,
      onPress: () => setOpen(true),
    },
  ];
  return (
    <>
      <FilterChips label="Empfänger der Nachricht" chips={chips} />
      <BottomSheet
        open={open}
        title="Empfänger"
        closeLabel="Schließen"
        onClose={() => setOpen(false)}
        footer={
          <AppButton tone="primary" onClick={() => setOpen(false)}>
            {props.loading
              ? 'Fertig'
              : `Fertig (${props.selection.count} Empfänger)`}
          </AppButton>
        }
      >
        <MessageRecipients {...props} inSheet />
      </BottomSheet>
    </>
  );
}

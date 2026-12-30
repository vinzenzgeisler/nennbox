import type { ComponentProps } from 'react';
import { useListWaiver } from '../ListWaiverReceipts.js';
import { EntryChangeRequests } from './EntryChangeRequests.js';
import { EntryDesktopMissing } from './EntryDesktopMissing.js';
import { EntryMobileMissing } from './EntryMobileMissing.js';

type Props = ComponentProps<typeof EntryDesktopMissing> & {
  compact: boolean;
  busy: boolean;
  onUpdated: ComponentProps<typeof EntryChangeRequests>['onUpdated'];
};

export function EntryMissing({ compact, busy, onUpdated, ...props }: Props) {
  const waiver = useListWaiver();
  const Missing = compact ? EntryMobileMissing : EntryDesktopMissing;
  return (
    <EntryChangeRequests
      entry={props.entry}
      compact={compact}
      busy={busy}
      onUpdated={onUpdated}
    >
      {(rows, count) => (
        <Missing
          {...props}
          changeCount={count}
          {...(waiver.canMark
            ? {
                onWaiver: () => void waiver.mark([props.entry], onUpdated),
                waiverBusy: waiver.busy,
              }
            : {})}
        >
          {rows}
        </Missing>
      )}
    </EntryChangeRequests>
  );
}

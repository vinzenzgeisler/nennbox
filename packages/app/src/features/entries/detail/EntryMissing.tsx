import { useState, type ComponentProps } from 'react';
import { EntryDuplicateCompare } from './EntryDuplicateCompare.js';
import { useListWaiver } from '../ListWaiverReceipts.js';
import { EntryChangeRequests } from './EntryChangeRequests.js';
import { EntryDesktopMissing } from './EntryDesktopMissing.js';
import { EntryMobileMissing } from './EntryMobileMissing.js';

type Props = ComponentProps<typeof EntryDesktopMissing> & {
  compact: boolean;
  onCancel?: (() => void) | undefined;
  busy: boolean;
  onUpdated: ComponentProps<typeof EntryChangeRequests>['onUpdated'];
};

export function EntryMissing({
  compact,
  busy,
  onUpdated,
  onCancel,
  ...props
}: Props) {
  const [compareId, setCompareId] = useState<string | null>(null);
  const waiver = useListWaiver();
  const Missing = compact ? EntryMobileMissing : EntryDesktopMissing;
  return (
    <>
      <EntryChangeRequests
        entry={props.entry}
        compact={compact}
        busy={busy}
        onUpdated={onUpdated}
      >
        {(rows, count) => (
          <Missing
            {...props}
            onOpenRelated={async (id) => setCompareId(id)}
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
      {compareId && (
        <EntryDuplicateCompare
          key={props.entry.id + compareId}
          entry={props.entry}
          otherId={compareId}
          onClose={() => setCompareId(null)}
          onUpdated={onUpdated}
          onOpen={props.onOpenRelated}
          onCancel={onCancel}
          busy={busy}
        />
      )}
    </>
  );
}

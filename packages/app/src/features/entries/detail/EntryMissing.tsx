import type { ComponentProps } from 'react';
import { EntryChangeRequests } from './EntryChangeRequests.js';
import { EntryDesktopMissing } from './EntryDesktopMissing.js';
import { EntryMobileMissing } from './EntryMobileMissing.js';

type Props = ComponentProps<typeof EntryDesktopMissing> & {
  compact: boolean;
  busy: boolean;
  onUpdated: ComponentProps<typeof EntryChangeRequests>['onUpdated'];
};

export function EntryMissing({ compact, busy, onUpdated, ...props }: Props) {
  const Missing = compact ? EntryMobileMissing : EntryDesktopMissing;
  return (
    <EntryChangeRequests
      entry={props.entry}
      compact={compact}
      busy={busy}
      onUpdated={onUpdated}
    >
      {(rows, count) => (
        <Missing {...props} changeCount={count}>
          {rows}
        </Missing>
      )}
    </EntryChangeRequests>
  );
}

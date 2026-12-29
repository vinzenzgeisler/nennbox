import type { ComponentProps } from 'react';
import type { EntryResponse as Entry } from '@nennbox/contracts';
import { EntryPreview } from './EntryPreview.js';
import { EntryStatusToast } from '../entries/EntryStatusToast.js';
import type { MessageSeed } from '../messages/messageSeed.js';
import type { usePreviewStatusChange } from './usePreviewStatusChange.js';
export function ShellEntryPreview({
  entry,
  status,
  onMessage,
  ...props
}: Omit<
  ComponentProps<typeof EntryPreview>,
  'entry' | 'onMessage' | 'onNextAction' | 'feedback'
> & {
  entry: Entry | null;
  status: ReturnType<typeof usePreviewStatusChange>;
  onMessage: (seed: MessageSeed) => void;
}) {
  if (!entry) return undefined;
  return (
    <EntryPreview
      {...props}
      entry={entry}
      onMessage={() =>
        onMessage({
          entryId: entry.id,
          subject: 'Bitte reiche deine Unterlagen nach',
          body: 'Hallo {{firstName}},\n\nbitte reiche die noch fehlenden Unterlagen für deine Nennung nach, damit wir sie vollständig bearbeiten können.',
        })
      }
      onNextAction={status.changeStatus}
      feedback={
        status.notice && (
          <EntryStatusToast notice={status.notice} clear={status.clearNotice} />
        )
      }
    />
  );
}

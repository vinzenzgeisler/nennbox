import { EntryShareButton } from './EntryShareButton.js';
import { assignedNumber, numberWish } from '../entryStartNumber.js';
import { AppThumb, ImageLightbox } from '@nennbox/ui';
import type { ReactNode } from 'react';
import type { EntryResponse as Entry } from '@nennbox/contracts';
export function EntryDetailHeader({
  entry,
  actions,
  compact = false,
}: {
  entry: Entry;
  actions: ReactNode;
  /** Phone: no placeholder picture, only a real vehicle photo. */
  compact?: boolean;
}) {
  const details = entry.adminDetails!;
  return (
    <>
      <div className="nb-entry-identity">
        {details.vehicle.imageUrl ? (
          <ImageLightbox
            className="nb-entry-identity-image"
            src={details.vehicle.imageUrl}
            alt={`${details.vehicle.make} ${details.vehicle.model}`.trim()}
          />
        ) : (
          !compact && <AppThumb className="nb-entry-identity-image" />
        )}
        <div>
          <h1>{details.driver.name}</h1>
          <p>
            {assignedNumber(entry)
              ? `Nr. ${assignedNumber(entry)}`
              : numberWish(entry)
                ? `Wunsch: ${numberWish(entry)}`
                : 'Ohne Startnummer'}{' '}
            · {details.vehicle.make} {details.vehicle.model} ·{' '}
            {details.eventClass.name}
            {entry.orgaCode && (
              <>
                {' '}
                · <code>{entry.orgaCode}</code>
              </>
            )}
          </p>
        </div>
      </div>
      <div className="nb-entry-header-actions">
        <EntryShareButton entryId={entry.id} />
        {actions}
      </div>
    </>
  );
}

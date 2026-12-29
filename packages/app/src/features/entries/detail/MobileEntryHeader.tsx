import { EntryShareButton } from './EntryShareButton.js';
import { MobilePageHeader } from '@nennbox/ui';
import type { EntryResponse as Entry } from '@nennbox/contracts';
import type { WorkflowView } from '../AdminEntriesModel.js';
import { assignedNumber, numberWish } from '../entryStartNumber.js';
import { statusTone } from '../statusTone.js';

/**
 * Header of the phone detail (#316): round back button, "Nr. · Klasse" with the
 * status pill, the name as large title that condenses into the slim bar on
 * scrolling, vehicle and organiser code below.
 */
export function MobileEntryHeader({
  entry,
  workflow,
  onBack,
}: {
  entry: Entry;
  workflow: WorkflowView | null;
  onBack: () => void;
}) {
  const details = entry.adminDetails!;
  const status = workflow?.statuses.find(
    (item) => (item.id ?? item.key) === entry.acceptanceStatus,
  );
  const number = assignedNumber(entry)
    ? `Nr. ${assignedNumber(entry)}`
    : numberWish(entry)
      ? `Wunsch: ${numberWish(entry)}`
      : 'Ohne Startnummer';
  return (
    <MobilePageHeader
      title={details.driver.name}
      onBack={onBack}
      trailing={<EntryShareButton entryId={entry.id} />}
      backLabel="Zurück zu den Nennungen"
      kicker={
        <div className="nb-mdetail-kicker">
          <span>
            {number} · {details.eventClass.name}
          </span>
          <span
            className="nb-mrow-pill"
            data-tone={statusTone(status?.category)}
          >
            {status?.labels.de ?? entry.acceptanceStatus}
          </span>
        </div>
      }
      description={
        <>
          {details.vehicle.make} {details.vehicle.model}
          {entry.orgaCode && (
            <>
              {' '}
              · Orga-Code <code>{entry.orgaCode}</code>
            </>
          )}
        </>
      }
    />
  );
}

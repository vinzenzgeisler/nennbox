import { EntryChangeRequests } from './EntryChangeRequests.js';
import { PrintDocuments } from '../../print-documents/PrintDocuments.js';
import { EntryWaiver } from '../../print-documents/EntryWaiver.js';
import { useSessionPermission } from '../../shell/SessionPermissions.js';
import { EntryWarnings } from '../warnings/EntryWarnings.js';
import type { EntryWarning } from '../warnings/entryWarnings.js';
import { AppNotice } from '@nennbox/ui';
import type { EntryResponse as Entry } from '@nennbox/contracts';
import type { Pending } from './EntryDetailPending.js';
import type { useEntryDetailApi } from './useEntryDetailApi.js';
import type { useEntryDocumentActions } from '../documents/useEntryDocumentActions.js';
import type { useEntryMessages } from './useEntryDetailReads.js';
import type { TimelineItem } from './entryDetailModel.js';
import type { UploadLine } from '../documents/documentLines.js';
import { EntryStartNumber } from './EntryStartNumber.js';
import { EntryDriverSection } from './EntryDriverSection.js';
import { EntryVehicleSection } from './EntryVehicleSection.js';
import { EntryPassengerBlocks } from './EntryPassengerSection.js';
import { EntryCustomAnswers } from './EntryCustomAnswers.js';
import { EntryDocumentsSection } from './EntryDocumentsSection.js';
import { EntryConsentsSection } from './EntryConsentsSection.js';
import { EntryMessagesSection } from './EntryMessagesSection.js';
import { EntryConfirmation } from './EntryConfirmation.js';
import { EntryHistorySection } from './EntryHistorySection.js';
import { EntryChallengeLock } from './EntryChallengeLock.js';
export function EntryDetailContent({
  entry,
  warnings = [],
  tab,
  numberOpen,
  error,
  pending,
  busy,
  api,
  documents,
  messages,
  timeline,
  requestDocument,
  writeMessage,
  onUpdated,
  setNotice,
  setPending,
}: {
  entry: Entry;
  warnings?: EntryWarning[];
  tab: string;
  numberOpen: boolean;
  error: string;
  pending: Pending | null;
  busy: boolean;
  api: ReturnType<typeof useEntryDetailApi>;
  documents: ReturnType<typeof useEntryDocumentActions>;
  messages: ReturnType<typeof useEntryMessages>;
  timeline: TimelineItem[];
  requestDocument: ((line: UploadLine) => void) | undefined;
  writeMessage: (() => void) | undefined;
  onUpdated: (entry: Entry | null, refresh?: boolean) => void;
  setNotice: (notice: { message: string }) => void;
  setPending: (pending: Pending) => void;
}) {
  const canWrite = useSessionPermission('entry:write');
  const canReadTickets = useSessionPermission('ticket:read');
  return (
    <>
      {error && !pending && <AppNotice tone="error">{error}</AppNotice>}
      {documents.error && <AppNotice tone="error">{documents.error}</AppNotice>}
      {numberOpen && entry.availableActions?.includes('start_number') && (
        <EntryStartNumber
          entry={entry}
          onUpdated={(entry) => {
            onUpdated(entry);
            setNotice({ message: 'Startnummer gespeichert' });
          }}
        />
      )}
      {entry.adminDetails?.challengeLock &&
        (tab === 'overview' || tab === 'history') && (
          <EntryChallengeLock
            lockedAt={entry.adminDetails.challengeLock.lockedAt}
          />
        )}
      {tab === 'overview' && (
        <>
          <div className="nb-entry-overview-columns">
            <EntryDriverSection
              warnings={warnings}
              driver={entry.adminDetails!.driver}
              passenger={entry.adminDetails!.passenger ?? null}
              busy={api.busy}
              onSave={api.saveDriver}
              onRevokeAccess={api.revokePortalAccess}
            />
            <EntryVehicleSection
              warnings={warnings}
              vehicle={entry.adminDetails!.vehicle}
              eventClass={entry.adminDetails!.eventClass}
              busy={api.busy}
              onSave={api.saveVehicle}
            />
          </div>
          <EntryWarnings warnings={warnings} fields={['documentValidUntil']} />
          <EntryPassengerBlocks details={entry.adminDetails!} />
          <EntryCustomAnswers answers={entry.adminDetails!.customAnswers} />
          {/* This independent read must not move the already usable driver/vehicle fields. */}
          <EntryChangeRequests
            key={entry.id}
            entry={entry}
            busy={busy || api.busy}
            onUpdated={onUpdated}
          />
        </>
      )}
      {tab === 'documents' && (
        <>
          <PrintDocuments
            key={entry.id}
            eventId={entry.eventId}
            entryId={entry.id}
          />
          <EntryWaiver
            key={`waiver-${entry.id}`}
            entry={entry}
            onUpdated={onUpdated}
          />
          <EntryWarnings warnings={warnings} fields={['documentValidUntil']} />
          <EntryDocumentsSection
            entry={entry}
            busy={busy || api.busy}
            onReviewDocument={(line) => void documents.review(line)}
            onRejectDocument={documents.startReject}
            onRequestDocument={requestDocument}
            onDimensionAction={(action) =>
              setPending({ kind: 'dimension', action })
            }
            onRecordPayment={() => setPending({ kind: 'payment' })}
            onRefundPayment={() => setPending({ kind: 'refund' })}
            onReconcileRefund={(key, amountCents, currency) =>
              setPending({
                kind: 'reconcile_refund',
                key,
                amountCents,
                currency,
              })
            }
            onAbandonRefund={(key, amountCents, currency) =>
              setPending({ kind: 'abandon_refund', key, amountCents, currency })
            }
          />
          <EntryConsentsSection
            consents={entry.adminDetails!.consents ?? []}
            passengerConsents={entry.adminDetails!.passenger?.consents}
          />
        </>
      )}
      {tab === 'messages' && (
        <>
          {canReadTickets && (
            <p>
              <a
                href={`/app/tickets?eventId=${encodeURIComponent(entry.eventId)}&entry=${encodeURIComponent(entry.id)}`}
              >
                Tickets zu dieser Nennung öffnen
              </a>
            </p>
          )}
          <EntryMessagesSection
            messages={messages.items}
            failed={messages.failed}
            onWrite={writeMessage}
          />
        </>
      )}
      {tab === 'documents' && canWrite && (
        <EntryConfirmation
          eventId={entry.eventId}
          groupId={entry.registrationGroupId}
        />
      )}
      {tab === 'history' && <EntryHistorySection items={timeline} />}
    </>
  );
}

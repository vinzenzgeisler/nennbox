import { useEntryWarnings } from './warnings/useEntryWarnings.js';
import { EntryWarningsStatus } from './warnings/EntryWarnings.js';
import { useEntryQuickAction } from './useEntryQuickAction.js';
import type { EntryQuickActionRequest } from './entryQuickActions.js';
import { EntryDetailDialogs } from './detail/EntryDetailDialogs.js';
import { entryStatusDialog } from './detail/entryStatusDialog.js';
import { useEntryDetailConfirm } from './detail/useEntryDetailConfirm.js';
import { EntryDetailContent } from './detail/EntryDetailContent.js';
import { useMemo, useState, type ComponentProps } from 'react';
import { AppButton, EntryDetailPage, useCompactTouch } from '@nennbox/ui';
import { EntryMobileActions } from './detail/EntryMobileActions.js';
import { EntryDesktopActions } from './detail/EntryDesktopActions.js';
import { EntryMissing } from './detail/EntryMissing.js';
import { EntryAdmissionProgress } from './detail/EntryAdmissionProgress.js';
import './detail/entry-desktop.css';
import { entryDetailTabs } from './detail/entryDetailTabs.js';
import type { EntryResponse as Entry } from '@nennbox/contracts';
import type { Outcome, WorkflowView } from './AdminEntriesModel.js';
import type { Pending } from './detail/EntryDetailPending.js';
import { duplicateCancelAction } from './detail/duplicateCancelAction.js';
import { EntryActionRail } from './detail/EntryActionRail.js';
import { requestableUploads } from './documents/documentLines.js';
import type { UploadLine } from './documents/documentLines.js';
import {
  requestAllMessageSeed,
  requestMessageSeed,
} from './documents/requestMessage.js';
import { useEntryDocumentActions } from './documents/useEntryDocumentActions.js';
import type { MessageSeed } from '../messages/messageSeed.js';
import { entryCan, timelineFor } from './detail/entryDetailModel.js';
import { EntryProperties } from './detail/EntryProperties.js';
import { EntryStatusToast } from './EntryStatusToast.js';
import { EntryDetailActions } from './detail/EntryDetailActions.js';
import { EntryDetailHeader } from './detail/EntryDetailHeader.js';
import { ActionsSheetProvider } from './detail/EntryActionsSheetState.js';
import { MobileEntryHeader } from './detail/MobileEntryHeader.js';
import { useEntryDetailApi } from './detail/useEntryDetailApi.js';
import {
  useDimensionLabels,
  useEntryMessages,
} from './detail/useEntryDetailReads.js';
export function AdminEntryDetail({
  activeTab,
  onTab,
  quickActionRequest,
  onQuickActionHandled,
  selected,
  classes,
  workflow,
  busy,
  error,
  transition,
  onBack,
  onUpdated,
  onMessage,
  navigation,
  onChangeStatus,
  onNotice,
  onOpenRelated,
}: {
  activeTab?: string;
  onTab?: (tab: string) => void;
  quickActionRequest?: EntryQuickActionRequest | null;
  onQuickActionHandled?: () => void;
  onNotice?: (message: string) => void;
  onOpenRelated?: ((id: string) => Promise<void>) | undefined;
  navigation?: import('react').ReactNode;
  onChangeStatus?: (entry: Entry, status: string) => Promise<void>;
  selected: Entry;
  classes: Array<{ id: string; name: string; closed?: boolean }>;
  workflow: WorkflowView | null;
  busy: boolean;
  error: string;
  transition: (
    type: 'acceptance' | 'verification',
    status: string,
    reason: string,
  ) => Promise<Outcome>;
  onBack: () => void;
  onUpdated: (entry: Entry | null, refresh?: boolean) => void;
  onMessage?: ((seed: MessageSeed) => void) | undefined;
}) {
  const compact = useCompactTouch();
  const warnings = useEntryWarnings(selected.eventId, selected.id, selected);
  const fieldWarnings = warnings.warnings.filter(
    (warning) => warning.ruleId !== 'duplicatePerson',
  );
  const [localTab, setLocalTab] = useState('overview');
  const tab = activeTab ?? localTab;
  const setTab = onTab ?? setLocalTab;
  const [numberRequest, setNumberRequest] = useState(0);
  const [notice, setNotice] = useState<{ message: string } | null>(null);
  const notify = (message: string) =>
    onNotice ? onNotice(message) : setNotice({ message });
  const api = useEntryDetailApi(selected, onUpdated, () =>
    notify('Änderung gespeichert'),
  );
  const documents = useEntryDocumentActions(api);
  const message = entryCan(selected, 'message') ? onMessage : undefined;
  const writeMessage = message && (() => message({ entryId: selected.id }));
  const requestDocument =
    message &&
    ((line: UploadLine) => message(requestMessageSeed(selected.id, line)));
  const missingUploads = requestableUploads(selected);
  const requestDocuments =
    message && missingUploads.length
      ? () => message(requestAllMessageSeed(selected.id, missingUploads))
      : undefined;
  const messages = useEntryMessages(selected);
  const dimensionLabels = useDimensionLabels(selected.eventId);
  const [pending, setPending] = useState<Pending | null>(null);
  const details = selected.adminDetails;
  const {
    close,
    dialogError,
    setDialogError,
    confirm,
    confirmAdminAction,
    changeDetailStatus,
  } = useEntryDetailConfirm({
    selected,
    workflow,
    api,
    pending,
    setPending,
    transition,
    notify,
    onUpdated,
    onBack,
    onChangeStatus,
  });
  const timeline = useMemo(
    () => timelineFor(selected, workflow, dimensionLabels),
    [selected, workflow, dimensionLabels],
  );
  useEntryQuickAction({
    request: quickActionRequest,
    entry: selected,
    workflow,
    onMessage,
    setTab,
    setNumberRequest,
    setPending,
    onHandled: onQuickActionHandled,
  });
  if (!details)
    return <p role="alert">Die Details dieser Nennung sind nicht verfügbar.</p>;
  const dialog = entryStatusDialog(pending, workflow);
  const railProps: ComponentProps<typeof EntryActionRail> = {
    entry: selected,
    workflow,
    busy: busy || api.busy,
    onStatus: changeDetailStatus,
    onVerify: () => setPending({ kind: 'verify' }),
    onPayment: () => setPending({ kind: 'payment' }),
    onDimension: (action) => setPending({ kind: 'dimension', action }),
    onAdminAction: (action) => setPending({ kind: 'admin', action }),
    onPassenger: (action) => setPending({ kind: 'passenger', action }),
    onMessage: writeMessage,
    onRequestDocument: requestDocument,
  };
  return (
    <ActionsSheetProvider>
      <section
        aria-label="Nennung im Detail"
        className={
          compact
            ? 'admin-detail-view'
            : 'admin-detail-view admin-detail-desktop'
        }
      >
        <EntryDetailPage
          navigation={
            compact ? undefined : (
              <>
                <AppButton tone="ghost" onClick={onBack}>
                  ‹ Nennungen
                </AppButton>
                {navigation}
              </>
            )
          }
          tabs={entryDetailTabs(selected, compact, messages.items?.length)}
          activeTab={tab}
          onTab={setTab}
          progress={
            compact ? null : <EntryAdmissionProgress entry={selected} />
          }
          sidebar={
            <>
              {!compact && (
                <EntryDesktopActions
                  {...railProps}
                  onRequestDocuments={requestDocuments}
                />
              )}
              <EntryProperties
                warnings={fieldWarnings}
                recent={timeline}
                entry={selected}
                onOpenRelated={onOpenRelated}
                busy={api.busy}
                numberRequest={numberRequest}
                onUpdated={onUpdated}
                performAdminAction={api.performAdminAction}
                onSaved={() => notify('Startnummer gespeichert')}
                onPayments={() => setTab('documents')}
                saveNote={(text) =>
                  api.performAdminAction({
                    kind: 'note',
                    visibility: 'internal',
                    text,
                  })
                }
              />
            </>
          }
          header={
            compact ? (
              <MobileEntryHeader
                entry={selected}
                workflow={workflow}
                onBack={onBack}
              />
            ) : (
              <EntryDetailHeader
                entry={selected}
                compact={compact}
                actions={
                  <EntryDetailActions
                    selected={selected}
                    workflow={workflow}
                    busy={busy || api.busy}
                    onStatus={changeDetailStatus}
                  />
                }
              />
            )
          }
        >
          {tab === 'overview' && (
            <EntryMissing
              compact={compact}
              onCancel={duplicateCancelAction(
                selected,
                workflow,
                changeDetailStatus,
              )}
              busy={busy || api.busy}
              onUpdated={onUpdated}
              entry={selected}
              onTab={setTab}
              warnings={warnings.warnings}
              onOpenRelated={onOpenRelated}
            />
          )}
          <EntryWarningsStatus {...warnings} />
          <EntryDetailContent
            entry={selected}
            warnings={fieldWarnings}
            tab={tab}
            error={error}
            pending={pending}
            busy={busy}
            api={api}
            documents={documents}
            messages={messages}
            timeline={timeline}
            requestDocument={requestDocument}
            writeMessage={writeMessage}
            onUpdated={onUpdated}
            setPending={setPending}
          />
        </EntryDetailPage>
        {compact && (
          <EntryMobileActions
            {...railProps}
            requestDocuments={requestDocuments}
          />
        )}
        <EntryStatusToast notice={notice} clear={() => setNotice(null)} />
        <EntryDetailDialogs
          entry={selected}
          classes={classes}
          pending={pending}
          dialog={dialog}
          busy={busy}
          api={api}
          documents={documents}
          dialogError={dialogError}
          confirm={confirm}
          close={close}
          confirmAdminAction={confirmAdminAction}
          setDialogError={setDialogError}
        />
      </section>
    </ActionsSheetProvider>
  );
}

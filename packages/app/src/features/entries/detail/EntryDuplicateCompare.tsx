import { useCallback, useEffect, useRef, useState } from 'react';
import { z } from 'zod';
import { EntryResponse, type EntryResponse as Entry } from '@nennbox/contracts';
import {
  AppActions,
  AppButton,
  AppNotice,
  AppStatusPill,
  BottomSheet,
  RecordComparison,
} from '@nennbox/ui';
import { apiRequest } from '../../remote/apiRequest.js';
import { useRemoteResource } from '../../remote/useRemoteResource.js';
import { useSessionPermission } from '../../shell/SessionPermissions.js';
import { detectAuthLocale } from '../../signin/signin-copy.js';
import { duplicateCompareCopy } from './duplicateCompareCopy.js';
import {
  comparisonStatus,
  duplicateCompareFields,
} from './duplicateCompareFields.js';
const response = z.object({
  entries: z.tuple([EntryResponse, EntryResponse]),
  messageCounts: z.record(z.string(), z.number()),
});
export function EntryDuplicateCompare({
  entry,
  otherId,
  onClose,
  onUpdated,
  onOpen,
  onCancel,
  busy,
}: {
  entry: Entry;
  otherId: string;
  onClose: () => void;
  onUpdated: (entry: Entry | null, refresh?: boolean) => void;
  onOpen: ((id: string) => Promise<void>) | undefined;
  onCancel: (() => void) | undefined;
  busy: boolean;
}) {
  const locale = detectAuthLocale();
  const copy = duplicateCompareCopy[locale];
  const canInspect = useSessionPermission('entry:inspect');
  const path =
    '/admin/events/' +
    encodeURIComponent(entry.eventId) +
    '/duplicate-pairs/' +
    encodeURIComponent(entry.id) +
    '/' +
    encodeURIComponent(otherId);
  const load = useCallback(
    (signal: AbortSignal) => apiRequest(path, response, { signal }),
    [path],
  );
  const { state, reload } = useRemoteResource(load);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const locked = useRef(false);
  const scope = useRef<AbortController | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    scope.current = controller;
    return () => controller.abort();
  }, []);
  async function keep() {
    const signal = scope.current?.signal;
    if (!canInspect || busy || locked.current || !signal || signal.aborted)
      return;
    locked.current = true;
    setSaving(true);
    setError('');
    try {
      await apiRequest(
        path + '/dismiss',
        z.object({ dismissed: z.literal(true) }),
        { method: 'POST', signal },
      );
      if (signal.aborted) return;
      window.dispatchEvent(new Event('nennbox:entries-changed'));
      const fresh = await apiRequest(
        '/admin/entries/' + encodeURIComponent(entry.id),
        EntryResponse,
        { signal },
      );
      if (!signal.aborted) {
        onUpdated(fresh, true);
        onClose();
      }
    } catch {
      if (!signal.aborted) setError(copy.error);
    } finally {
      if (!signal.aborted) {
        locked.current = false;
        setSaving(false);
      }
    }
  }
  const pair = state.status === 'ready' ? state.data.entries : null;
  const header = (item: Entry) => (
    <>
      <h3>{item.adminDetails?.driver.name || copy.unknown}</h3>
      <p>
        {copy.number} ·{' '}
        {item.assignedStartNumber ?? item.requestedStartNumber ?? '—'}
      </p>
      <p>
        {[item.adminDetails?.vehicle.make, item.adminDetails?.vehicle.model]
          .filter(Boolean)
          .join(' ')}
      </p>
      <p>{item.adminDetails?.eventClass.name}</p>
      <AppStatusPill status={comparisonStatus(item)}>
        {item.statusProjection?.dimensions.find((d) => d.key === 'entry')
          ?.label[locale] ?? item.acceptanceStatus}
      </AppStatusPill>
      {onOpen && (
        <AppButton
          tone="ghost"
          disabled={saving}
          onClick={() => {
            onClose();
            void onOpen(item.id);
          }}
        >
          {copy.open}
        </AppButton>
      )}
    </>
  );
  const summary = (item: Entry) => (
    <>
      <p>
        {copy.documents}: {item.statusProjection?.documents.complete ?? 0}/
        {item.statusProjection?.documents.total ?? 0}
      </p>
      <p>
        {copy.payment}:{' '}
        {item.statusProjection?.dimensions.find((d) => d.key === 'payment')
          ?.label[locale] ?? '—'}
      </p>
      <p>
        {copy.messages}:{' '}
        {state.status === 'ready'
          ? (state.data.messageCounts[item.id] ?? 0)
          : 0}
      </p>
      <p>
        {copy.waiver}: {item.waiverReceived ? copy.yes : copy.no}
      </p>
    </>
  );
  return (
    <BottomSheet
      open
      title={copy.title}
      closeLabel={copy.close}
      size="wide"
      onClose={() => {
        if (!saving) onClose();
      }}
      footer={
        <AppActions>
          {canInspect && pair && (
            <AppButton
              tone="primary"
              disabled={busy || saving}
              onClick={() => void keep()}
            >
              {copy.keep}
            </AppButton>
          )}
          {onCancel && pair && (
            <AppButton
              tone="danger"
              disabled={busy || saving}
              onClick={() => {
                onClose();
                onCancel();
              }}
            >
              {copy.cancel}
            </AppButton>
          )}
          <AppButton disabled={saving} onClick={onClose}>
            {copy.close}
          </AppButton>
        </AppActions>
      }
    >
      <p>{copy.hint}</p>
      {error && <AppNotice tone="error">{error}</AppNotice>}
      {state.status === 'loading' && <p role="status">{copy.loading}</p>}
      {state.status === 'error' && (
        <AppNotice tone="error">
          {copy.error}
          <AppButton onClick={reload}>{copy.retry}</AppButton>
        </AppNotice>
      )}
      {pair && (
        <RecordComparison
          headers={[header(pair[0]), header(pair[1])]}
          fields={duplicateCompareFields(pair, copy)}
          summaries={[summary(pair[0]), summary(pair[1])]}
          differentLabel={copy.different}
        />
      )}
    </BottomSheet>
  );
}

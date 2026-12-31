import { useSessionPermission } from '../shell/SessionPermissions.js';
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type Dispatch,
  type SetStateAction,
} from 'react';
import { EntryResponse } from '@nennbox/contracts';
import type { EntryResponse as Entry } from '@nennbox/contracts';
import type { WorkflowView, Gate, Outcome } from './AdminEntriesModel.js';
import { begin, invalidate, isCurrent, request } from './AdminEntriesModel.js';
import { confirmLargeSelection } from './confirmLargeSelection.js';

export function useAdminEntryActions({
  eventId,
  items,
  workflow,
  selected,
  setSelected,
  selectedIds,
  clearSelection,
  setRefreshRevision,
  setActionError,
}: {
  setActionError: Dispatch<SetStateAction<string>>;
  eventId: string;
  items: Entry[];
  workflow: WorkflowView | null;
  selected: Entry | null;
  setSelected: Dispatch<SetStateAction<Entry | null>>;
  selectedIds: Set<string>;
  clearSelection: () => void;
  setRefreshRevision: Dispatch<SetStateAction<number>>;
}) {
  const canWrite = useSessionPermission('entry:write');
  const [reason, setReason] = useState('');
  const [bulkNotice, setBulkNotice] = useState<{
    id: number;
    message: string;
  } | null>(null);
  const clearBulkNotice = useCallback(() => setBulkNotice(null), []);
  const [busy, setBusy] = useState(false);
  const detailGate = useRef<Gate>({ generation: 0, controller: null });
  const pendingEntry = useRef<{ id: string; promise: Promise<void> } | null>(
    null,
  );
  const transitionGate = useRef<Gate>({ generation: 0, controller: null });
  const invalidateActionRequests = useCallback(() => {
    invalidate(detailGate.current);
    pendingEntry.current = null;
    invalidate(transitionGate.current);
  }, []);
  useEffect(() => () => invalidateActionRequests(), [invalidateActionRequests]);
  const openEntry = useCallback(
    (id: string, reload = false) => {
      // click, click, dblclick share one read. Keep the existing split and preview mounted.
      if (pendingEntry.current?.id === id) return pendingEntry.current.promise;
      if (selected?.id === id && !reload) {
        invalidate(detailGate.current);
        pendingEntry.current = null;
        return Promise.resolve();
      }
      const promise = (async () => {
        invalidate(transitionGate.current);
        setBusy(false);
        const requestedEventId = eventId;
        const { generation, controller } = begin(detailGate.current);
        setReason('');
        setActionError('');
        try {
          const response = await request(
            `/admin/entries/${encodeURIComponent(id)}`,
            { signal: controller.signal },
          );
          if (!isCurrent(detailGate.current, generation, controller)) return;
          if (!response.ok) {
            setActionError(
              response.status === 401
                ? 'Deine Anmeldung ist abgelaufen. Bitte melde dich erneut an.'
                : response.status === 403
                  ? 'Du darfst diese Nennung nicht ansehen.'
                  : 'Die Nennung konnte nicht geladen werden.',
            );
            return;
          }
          const entry = EntryResponse.parse(await response.json());
          if (
            isCurrent(detailGate.current, generation, controller) &&
            eventId === requestedEventId &&
            entry.eventId === requestedEventId
          )
            setSelected(entry);
        } catch {
          if (isCurrent(detailGate.current, generation, controller))
            setActionError('Die Nennung konnte nicht geladen werden.');
        } finally {
          if (detailGate.current.controller === controller)
            detailGate.current.controller = null;
        }
      })();
      pendingEntry.current = { id, promise };
      void promise.finally(() => {
        if (pendingEntry.current?.promise === promise)
          pendingEntry.current = null;
      });
      return promise;
    },
    [eventId, selected?.id, setActionError, setSelected],
  );

  /**
   * Changes the status of the selected entry. The outcome carries the failure text so the
   * dialog that started the change can show it; superseded requests resolve without a message.
   */
  async function transition(
    transitionType: 'acceptance' | 'verification',
    status: string,
    reasonOverride?: string,
  ): Promise<Outcome> {
    const current = selected;
    const requestedReason = (reasonOverride ?? reason).trim();
    const ignored: Outcome = { ok: false, message: '' };
    if (!current || !requestedReason) return ignored;
    const requestedEventId = eventId;
    let outcome: Outcome = ignored;
    const { generation, controller } = begin(transitionGate.current);
    setBusy(true);
    setActionError('');
    try {
      const response = await request(
        `/admin/entries/${encodeURIComponent(current.id)}/transitions`,
        {
          method: 'POST',
          signal: controller.signal,
          body: JSON.stringify({
            transition: transitionType,
            status,
            reason: requestedReason,
          }),
        },
      );
      if (!isCurrent(transitionGate.current, generation, controller))
        return ignored;
      if (!response.ok) {
        const reason =
          response.status === 409
            ? (
                (await response.json().catch(() => null)) as {
                  reason?: string;
                } | null
              )?.reason
            : undefined;
        return (outcome = {
          ok: false,
          message:
            response.status === 401
              ? 'Deine Anmeldung ist abgelaufen. Bitte melde dich erneut an.'
              : response.status === 403
                ? 'Du darfst den Status dieser Nennung nicht ändern.'
                : reason === 'refund_in_progress'
                  ? 'Die Nennung kann noch nicht wieder aufgenommen werden: Eine Erstattung läuft noch bei Stripe. Bitte versuche es in einigen Minuten erneut.'
                  : reason === 'refund_needs_review'
                    ? 'Die Nennung kann nicht wieder aufgenommen werden: Eine Erstattung hängt und braucht deine Entscheidung. Öffne dafür die Unterlagen der Nennung.'
                    : reason === 'class_full_no_waitlist'
                      ? 'Die Nennung kann nicht wieder aufgenommen werden: Die Klasse ist inzwischen voll und der Workflow hat keinen Status für die Warteliste.'
                      : reason === 'concurrent_update'
                        ? 'Die Nennung wurde gerade gleichzeitig geändert. Bitte versuche es noch einmal.'
                        : 'Die Statusänderung wurde abgelehnt.',
        });
      }
      const updated = EntryResponse.parse(await response.json());
      if (
        !isCurrent(transitionGate.current, generation, controller) ||
        eventId !== requestedEventId ||
        selected?.id !== current.id ||
        updated.id !== current.id ||
        updated.eventId !== requestedEventId
      )
        return ignored;
      outcome = { ok: true };
      setSelected(updated);
      setReason('');
      setRefreshRevision((revision) => revision + 1);
    } catch {
      if (isCurrent(transitionGate.current, generation, controller))
        outcome = {
          ok: false,
          message: 'Die Statusänderung konnte nicht abgeschlossen werden.',
        };
    } finally {
      if (
        isCurrent(transitionGate.current, generation, controller) &&
        selected?.id === current.id &&
        eventId === requestedEventId
      )
        setBusy(false);
      if (transitionGate.current.controller === controller)
        transitionGate.current.controller = null;
    }
    return outcome;
  }

  const acceptedStatus = workflow?.statuses.find(
    (status) => status.category === 'accepted',
  );
  const acceptedStatusKey = acceptedStatus?.id ?? acceptedStatus?.key;
  const eligibleSelectedItems = items.filter(
    (item) =>
      canWrite &&
      selectedIds.has(item.id) &&
      acceptedStatusKey !== undefined &&
      (workflow?.transitions ?? []).some(
        (edge) =>
          edge.from === item.acceptanceStatus && edge.to === acceptedStatusKey,
      ),
  );

  async function bulkAccept() {
    const eligible = eligibleSelectedItems;
    if (!eligible.length) return;
    if (!confirmLargeSelection(eligible.length, 'Zulassen')) return;
    const requestedReason = window
      .prompt(
        `Zulassen für ${eligible.length} von ${selectedIds.size} Nennungen. Grund für den Audit-Verlauf:`,
      )
      ?.trim();
    if (!requestedReason) return;
    setBusy(true);
    setActionError('');
    try {
      const responses = await Promise.all(
        eligible.map((item) =>
          request(`/admin/entries/${encodeURIComponent(item.id)}/transitions`, {
            method: 'POST',
            body: JSON.stringify({
              transition: 'acceptance',
              status: acceptedStatusKey,
              reason: requestedReason,
            }),
          }),
        ),
      );
      if (responses.some((response) => !response.ok))
        throw new Error('bulk transition rejected');
      clearSelection();
      setBulkNotice({
        id: Date.now(),
        message: `${eligible.length} Nennungen zugelassen`,
      });
      setRefreshRevision((revision) => revision + 1);
    } catch {
      setActionError(
        'Ein Teil der Massenaktion konnte nicht abgeschlossen werden. Bitte Liste aktualisieren und prüfen.',
      );
      setRefreshRevision((revision) => revision + 1);
    } finally {
      setBusy(false);
    }
  }

  return {
    reason,
    setReason,
    busy,
    setBusy,
    openEntry,
    transition,
    invalidateActionRequests,
    acceptedStatusKey,
    eligibleSelectedItems,
    bulkAccept,
    bulkNotice,
    clearBulkNotice,
  };
}

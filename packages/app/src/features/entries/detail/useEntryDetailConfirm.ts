import { useState } from 'react';
import type { EntryResponse as Entry } from '@nennbox/contracts';
import type { Outcome, WorkflowView } from '../AdminEntriesModel.js';
import type { StatusStep } from './EntryActionRail.js';
import type { Pending } from './EntryDetailPending.js';
import type { useEntryDetailApi } from './useEntryDetailApi.js';

/** Confirmation flow of the entry detail: what a confirmed dialog does, and how a status step starts. */
export function useEntryDetailConfirm({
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
}: {
  selected: Entry;
  workflow: WorkflowView | null;
  api: ReturnType<typeof useEntryDetailApi>;
  pending: Pending | null;
  setPending: (pending: Pending | null) => void;
  transition: (
    type: 'acceptance' | 'verification',
    status: string,
    reason: string,
  ) => Promise<Outcome>;
  notify: (message: string) => void;
  onUpdated: (entry: Entry | null, refresh?: boolean) => void;
  onBack: () => void;
  onChangeStatus?:
    ((entry: Entry, status: string) => Promise<void>) | undefined;
}) {
  const [dialogError, setDialogError] = useState('');
  const details = selected.adminDetails;
  const close = () => {
    setPending(null);
    setDialogError('');
  };
  async function confirm(reason: string, amountCents?: number) {
    if (!pending) return;
    setDialogError('');
    if (
      pending.kind === 'payment' &&
      amountCents !== undefined &&
      details?.invoice
    ) {
      const result = await api.recordPayment(
        details.invoice.id,
        amountCents,
        reason,
      );
      return result.ok ? close() : setDialogError(result.message);
    }
    const direct =
      pending.kind === 'reconcile_refund' && details?.invoice
        ? await api.reconcileRefund(details.invoice.id, pending.key, reason)
        : pending.kind === 'abandon_refund' && details?.invoice
          ? await api.abandonRefund(details.invoice.id, pending.key, reason)
          : pending.kind === 'dimension'
            ? await api.transitionDimension(
                pending.action.dimension,
                pending.action.status,
                reason,
              )
            : null;
    if (direct) return direct.ok ? close() : setDialogError(direct.message);
    const result =
      pending.kind === 'verify'
        ? await transition('verification', 'verified', reason)
        : pending.kind === 'status'
          ? await transition('acceptance', pending.step.to, reason)
          : null;
    if (result?.ok) {
      notify('Änderung gespeichert');
      close();
    } else if (result) setDialogError(result.message);
  }
  async function confirmAdminAction(
    action: Parameters<typeof api.performAdminAction>[0],
  ) {
    const result = await api.performAdminAction(action);
    if (!result.ok) setDialogError(result.message);
    else if (action.kind === 'delete') {
      notify('Nennung gelöscht');
      onUpdated(null);
      onBack();
    } else close();
  }
  const changeDetailStatus = (step: StatusStep) => {
    const edge = workflow?.transitions.find(
      (item) => item.from === selected.acceptanceStatus && item.to === step.to,
    );
    const reversible =
      edge &&
      !edge.notify &&
      workflow?.transitions.some(
        (item) =>
          item.from === step.to &&
          item.to === selected.acceptanceStatus &&
          !item.notify,
      );
    if (reversible && onChangeStatus) void onChangeStatus(selected, step.to);
    else setPending({ kind: 'status', step });
  };

  return {
    close,
    dialogError,
    setDialogError,
    confirm,
    confirmAdminAction,
    changeDetailStatus,
  };
}

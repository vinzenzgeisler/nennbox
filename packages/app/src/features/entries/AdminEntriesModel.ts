import { adminFetch } from '../../auth.js';
import type { Dispatch, SetStateAction } from 'react';
import { EventSchema } from '@nennbox/contracts';

export type Event = ReturnType<typeof EventSchema.parse>;
export type ApiState =
  'loading' | 'ready' | 'unauthorized' | 'forbidden' | 'unavailable';
export type EntryQuery = {
  classId: string;
  acceptanceStatus: string;
  verificationStatus: string;
  paymentStatus: string;
  /** `'true'` limits the list to entries lacking a required document. */
  missingDocuments: string;
  pendingChanges?: string;
  waiverReceived?: string;
  search: string;
  sort: string;
  direction: string;
};
export const initialQuery: EntryQuery = {
  classId: '',
  acceptanceStatus: '',
  verificationStatus: '',
  paymentStatus: '',
  missingDocuments: '',
  pendingChanges: '',
  waiverReceived: '',
  search: '',
  sort: 'createdAt',
  direction: 'desc',
};
export type Gate = { generation: number; controller: AbortController | null };
export type WorkflowStatus = {
  id?: string;
  key: string;
  labels: { de: string; en: string };
  color: string;
  category: string;
};
export type WorkflowView = {
  statuses: WorkflowStatus[];
  transitions: Array<{
    from: string;
    to: string;
    reasonRequired: boolean;
    permission?: string | undefined;
    roles?: Array<'admin' | 'member'> | undefined;
    notify?: boolean | undefined;
  }>;
};

export async function request(
  path: string,
  init?: RequestInit,
): Promise<Response> {
  return adminFetch(path, {
    ...init,
    credentials: 'same-origin',
    cache: 'no-store',
    headers: { 'content-type': 'application/json', ...init?.headers },
  });
}
export function messageFor(status: number): ApiState {
  if (status === 401) return 'unauthorized';
  if (status === 403) return 'forbidden';
  return 'unavailable';
}
export function invalidate(gate: Gate) {
  gate.generation += 1;
  gate.controller?.abort();
  gate.controller = null;
}
export function begin(gate: Gate) {
  invalidate(gate);
  const controller = new AbortController();
  gate.controller = controller;
  return { generation: gate.generation, controller };
}
export function isCurrent(
  gate: Gate,
  generation: number,
  controller: AbortController,
) {
  return gate.generation === generation && !controller.signal.aborted;
}

/** Result of a change request; `message` is meant for the dialog or form that started it. */
export type Outcome = { ok: true } | { ok: false; message: string };

export function applyEntrySort(
  nextSort: string,
  nextDirection: string,
  setDraft: Dispatch<SetStateAction<EntryQuery>>,
  setPage: Dispatch<SetStateAction<number>>,
  clearSelection: () => void,
  setApplied: Dispatch<SetStateAction<EntryQuery>>,
) {
  setDraft((value) => ({ ...value, sort: nextSort, direction: nextDirection }));
  setPage(1);
  clearSelection();
  setApplied((value) => ({
    ...value,
    sort: nextSort,
    direction: nextDirection,
  }));
}

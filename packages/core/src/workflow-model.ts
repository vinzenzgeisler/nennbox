import {
  EntryStatusDimensionConfig,
  EntryStatusHintKey,
} from './status-config.js';
import { EntryStatusDimensionKey } from './status-config.js';
import { MembershipRole } from './providers.js';
import { OrganizationId } from './context.js';
import { RequestContext } from './context.js';

export type EntryVerificationStatus = 'unverified' | 'verified';

export type EntryAcceptanceStatus = string;

export const entryStatusMeanings = [
  'new',
  'in_progress',
  'missing',
  'done',
  'rejected',
  'not_relevant',
] as const;

export type EntryStatusMeaning = (typeof entryStatusMeanings)[number];

export const entryWorkflowCategories = [
  'pending',
  'accepted',
  'rejected',
  'waitlisted',
  'withdrawn',
] as const;

export type EntryWorkflowCategory = (typeof entryWorkflowCategories)[number];

export interface EntryWorkflowStatus {
  /** Immutable reference; missing only in legacy revisions, where key is the ID. */
  readonly id?: string;
  readonly key: string;
  readonly labels: { readonly de: string; readonly en: string };
  readonly color: string;
  readonly category: EntryWorkflowCategory;
  /** Fixed NENNBOX semantic; optional only for old persisted workflow revisions. */
  readonly meaning?: EntryStatusMeaning;
  /** Participant mail template selected when entering this status. */
  readonly notificationTemplate?: 'accepted' | 'rejected';
}

export interface EntryWorkflowTransition {
  readonly from: string;
  readonly to: string;
  readonly reasonRequired: boolean;
  readonly permission?: string;
  readonly roles?: readonly MembershipRole[];
  readonly notify?: boolean;
  /** Explicit return to pending; excluded from the forward workflow DAG. */
  readonly reopen?: boolean;
}

export interface EntryWorkflow {
  readonly version: number;
  readonly statuses: readonly EntryWorkflowStatus[];
  readonly transitions: readonly EntryWorkflowTransition[];
}

export interface EntryWorkflowRevision {
  readonly id: string;
  readonly organizationId: OrganizationId;
  readonly eventId: string | null;
  readonly workflow: EntryWorkflow;
  readonly version: number;
}

export interface EntryWorkflowRepository {
  getOrganization(ctx: RequestContext): Promise<EntryWorkflowRevision | null>;
  getEffective(
    ctx: RequestContext,
    eventId: string,
  ): Promise<EntryWorkflowRevision | null>;
  getPinnedForEntry(
    ctx: RequestContext,
    entryId: string,
  ): Promise<EntryWorkflowRevision | null>;
  setOrganization(
    ctx: RequestContext,
    workflow: EntryWorkflow,
    actor: string,
    reason: string,
  ): Promise<EntryWorkflowRevision>;
  setEvent(
    ctx: RequestContext,
    eventId: string,
    workflow: EntryWorkflow,
    actor: string,
    reason: string,
    options?: EntryWorkflowSaveOptions,
  ): Promise<EntryWorkflowRevision | null>;
  previewEvent?(
    ctx: RequestContext,
    eventId: string,
    workflow: EntryWorkflow,
    expectedRevisionId: string,
    statusMapping?: Readonly<Record<string, string>>,
  ): Promise<EntryWorkflowMigrationPreview | null>;
}

export interface EntryStatusDimensionRepository {
  getEvent(
    ctx: RequestContext,
    eventId: string,
  ): Promise<EntryStatusDimensionConfig | null>;
  setEvent(
    ctx: RequestContext,
    eventId: string,
    config: EntryStatusDimensionConfig,
    actor: string,
    reason: string,
  ): Promise<EntryStatusDimensionConfig | null>;
  transition(
    ctx: RequestContext,
    entryId: string,
    dimension: 'technical_inspection' | 'waiver',
    to: string,
    actor: string,
    reason: string,
  ): Promise<boolean | null>;
  updateHints(
    ctx: RequestContext,
    entryId: string,
    hints: Partial<Record<EntryStatusHintKey, boolean>>,
    actor: string,
    reason: string,
  ): Promise<boolean>;
}

export class EntryStatusInUseError extends Error {
  readonly dimension: EntryStatusDimensionKey;
  readonly status: string;

  constructor(dimension: EntryStatusDimensionKey, status: string) {
    super(`Cannot remove in-use status ${dimension}.${status}`);
    this.name = 'EntryStatusInUseError';
    this.dimension = dimension;
    this.status = status;
  }
}

export const defaultEntryWorkflow: EntryWorkflow = Object.freeze<EntryWorkflow>(
  {
    version: 1,
    statuses: [
      {
        key: 'pending',
        labels: { de: 'Ausstehend', en: 'Pending' },
        color: '#64748b',
        category: 'pending',
        meaning: 'new',
      },
      {
        key: 'waitlisted',
        labels: { de: 'Warteliste', en: 'Waitlisted' },
        color: '#a16207',
        category: 'waitlisted',
        meaning: 'in_progress',
      },
      {
        key: 'accepted',
        labels: { de: 'Zugelassen', en: 'Accepted' },
        color: '#15803d',
        category: 'accepted',
        meaning: 'done',
      },
      {
        key: 'rejected',
        labels: { de: 'Abgelehnt', en: 'Rejected' },
        color: '#b91c1c',
        category: 'rejected',
        meaning: 'rejected',
      },
      {
        key: 'withdrawn',
        labels: { de: 'Zurückgezogen', en: 'Withdrawn' },
        color: '#475569',
        category: 'withdrawn',
        meaning: 'not_relevant',
      },
    ],
    transitions: [
      ...['accepted', 'rejected', 'waitlisted', 'withdrawn'].map((to) => ({
        from: 'pending',
        to,
        reasonRequired: false,
      })),
      ...['accepted', 'rejected'].map((from) => ({
        from,
        to: 'withdrawn',
        reasonRequired: false,
      })),
      { from: 'waitlisted', to: 'accepted', reasonRequired: false },
      { from: 'waitlisted', to: 'rejected', reasonRequired: false },
      { from: 'waitlisted', to: 'withdrawn', reasonRequired: false },
      ...['accepted', 'rejected', 'waitlisted', 'withdrawn'].map((from) => ({
        from,
        to: 'pending',
        reasonRequired: true,
        permission: 'entry:write',
        notify: true,
        reopen: true,
      })),
    ],
  },
);

const defaultMeaningByCategory: Readonly<
  Record<EntryWorkflowCategory, EntryStatusMeaning>
> = Object.freeze({
  pending: 'new',
  accepted: 'done',
  rejected: 'rejected',
  waitlisted: 'in_progress',
  withdrawn: 'not_relevant',
});

/** Add stable semantics to legacy revisions while preserving their legacy color field. */
export function normalizeEntryWorkflow(workflow: EntryWorkflow): EntryWorkflow {
  return {
    ...workflow,
    statuses: workflow.statuses.map((status) => {
      const meaning =
        status.meaning ?? defaultMeaningByCategory[status.category];
      return {
        ...status,
        id: status.id ?? status.key,
        meaning,
      };
    }),
  };
}

export interface EntryWorkflowSaveOptions {
  readonly expectedRevisionId?: string | undefined;
  readonly migration?:
    | {
        readonly statusMapping: Readonly<Record<string, string>>;
        readonly expectedAffectedEntries: number;
        readonly expectedFingerprint: string;
      }
    | undefined;
}
export interface EntryWorkflowMigrationStatus {
  readonly revisionId: string;
  readonly statusId: string;
  readonly category: EntryWorkflowCategory;
  readonly count: number;
  readonly targetStatusId: string;
}
export interface EntryWorkflowMigrationPreview {
  readonly expectedRevisionId: string;
  readonly affectedEntries: number;
  readonly fingerprint: string;
  readonly statuses: readonly EntryWorkflowMigrationStatus[];
  readonly errors: readonly string[];
}
export class EntryWorkflowConflictError extends Error {
  constructor(readonly details: readonly string[]) {
    super('Workflow conflict');
    this.name = 'EntryWorkflowConflictError';
  }
}

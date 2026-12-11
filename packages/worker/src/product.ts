import { createEventRetentionTask } from './event-retention.js';
import { eq } from 'drizzle-orm';
import {
  createArtifactJobRepository,
  createPrintDocumentRepository,
  createEventRepository,
  createStaffEmailCodeCrypto,
  createStaffEmailDeliveryRepository,
  createEntryConfirmationRepository,
  createEntryExportRepository,
  createMailOutboxRepository,
  createModuleActivationRepository,
  createOrganizationRepository,
  createPaymentRecipientRepository,
  organizations,
  type Database,
  configureParticipantAccessKey,
} from '@nennbox/adapter-postgres';
import {
  createModuleRegistry,
  type CanonicalOrigin,
  type MailProvider,
  type DeploymentMailProvider,
  type PaymentProvider,
  type ModuleEntitlements,
  type ObjectStorageProvider,
} from '@nennbox/core';
import { createArtifactTask } from './artifacts.js';
import { createArtifactCleanupTask } from './artifact-cleanup.js';
import { composeWorkerTasks, type WorkerTaskHandler } from './index.js';
import { createMailOutboxTask } from './mail.js';
import {
  createStaffEmailCodeTask,
  createStaffEmailCodeCleanupTask,
} from './staff-email-code.js';
import { createModuleTasks } from './modules.js';
import { createRegistrationUploadCleanupTask } from './registration-upload-cleanup.js';
import { createParticipantMemoryCleanupTask } from './participant-memory-cleanup.js';
import { createParticipantMemoryRequestsTask } from './participant-memory-requests.js';
import { createRefundRetryTask } from './refund-retry.js';
import { createWaitlistDeadlineTask } from './waitlist-deadlines.js';
import { createPaymentRemindersTask } from './payment-reminders-task.js';

/** Jobs of the single server-configured organization only. */
export interface CommunityWorkerEdition {
  readonly deploymentMode: 'community';
  readonly organizationId: string;
}

/** Jobs of any active organization; the job envelope names the tenant. */
export interface CloudWorkerEdition {
  readonly deploymentMode: 'cloud';
}

export type ProductWorkerEdition = CommunityWorkerEdition | CloudWorkerEdition;

export interface ProductWorkerOptions {
  /** Prepared opt-in only after coordinated auth migrations. Never enabled by default. */
  readonly staffEmailCode?: {
    readonly provider: DeploymentMailProvider;
    readonly key: string;
  };
  readonly db: Database;
  readonly edition: ProductWorkerEdition;
  /** Artifact (PDF, CSV) and message-attachment storage; without it those jobs are not registered. */
  readonly storage?: ObjectStorageProvider;
  readonly canonicalOrigin?: CanonicalOrigin;
  /** Retention for expired, unattached registration uploads (default: seven days). */
  readonly registrationUploadRetentionDays?: number;
  readonly participantMemoryRetention?: import('@nennbox/core').ParticipantMemoryRetention;
  /** Outbound mail; without it the mail outbox job is not registered. */
  readonly mail?: {
    readonly provider: MailProvider;
    /** Verified origin per organization; verification and resume links are bound to it. */
    readonly canonicalOrigin: CanonicalOrigin;
    readonly leaseMs: number;
    readonly invitationTokenKey?: string;
    readonly ticketReplies?: {
      key: string;
      domain: string;
      organizationId: string;
    };
  };
  /** Online payment provider; without it no refund retry job is registered. */
  readonly payments?: {
    readonly provider: PaymentProvider;
    /** How long an unfinished automatic refund waits before it is taken up again. */
    readonly refundRetryAfterMs?: number;
  };
  readonly entitlements?: ModuleEntitlements;
  /** Called when a module job is dropped because its module is not active. */
  readonly onRejected?: (task: string, reason: string) => void;
}

export interface ProductWorker {
  readonly taskList: Record<string, WorkerTaskHandler>;
}

/**
 * Builds the complete product job set from the database and the edition's ports.
 * Tenant tasks rebuild context from the envelope and reject unknown, disabled
 * or (in Community) foreign organizations. Explicitly configured deployment
 * authentication tasks have no tenant context and use a separate delivery port.
 */
export function createProductWorker(
  options: ProductWorkerOptions,
): ProductWorker {
  const { db, edition, storage, mail } = options;
  // Reminders and other worker-side mails mint personal links with this key (#291).
  configureParticipantAccessKey(mail?.invitationTokenKey);
  const tenant = {
    deploymentMode: edition.deploymentMode,
    ...(edition.deploymentMode === 'community'
      ? { communityOrganizationId: edition.organizationId }
      : {}),
    getOrganization: async (id: string) => {
      const [organization] = await db
        .select({ status: organizations.status })
        .from(organizations)
        .where(eq(organizations.id, id));
      return organization ?? null;
    },
  };
  // Module jobs are guarded per organization and event (ADR 0004). No modules ship jobs yet.
  const moduleTasks = createModuleTasks({
    ...tenant,
    modules: {
      registry: createModuleRegistry([]),
      activations: createModuleActivationRepository(db),
      ...(options.entitlements ? { entitlements: options.entitlements } : {}),
    },
    handlers: {},
    ...(options.onRejected ? { onRejected: options.onRejected } : {}),
  });
  const artifactTasks = storage
    ? {
        artifact_cleanup: createArtifactCleanupTask({
          db,
          storage,
          ...(edition.deploymentMode === 'community'
            ? { communityOrganizationId: edition.organizationId }
            : {}),
        }),
        artifact_generate: createArtifactTask({
          ...tenant,
          jobs: createArtifactJobRepository(db),
          printDocuments: createPrintDocumentRepository(db),
          events: createEventRepository(db),
          ...((options.canonicalOrigin ?? mail?.canonicalOrigin)
            ? {
                canonicalOrigin:
                  options.canonicalOrigin ?? mail!.canonicalOrigin,
              }
            : {}),
          organizations: createOrganizationRepository(db),
          confirmations: createEntryConfirmationRepository(db),
          exports: createEntryExportRepository(db),
          storage,
          paymentRecipients: createPaymentRecipientRepository(db),
        }),
      }
    : {};
  const registrationUploadCleanupTasks = storage
    ? {
        registration_upload_cleanup: createRegistrationUploadCleanupTask({
          db,
          storage,
          ...(edition.deploymentMode === 'community'
            ? { communityOrganizationId: edition.organizationId }
            : {}),
          retentionDays: options.registrationUploadRetentionDays ?? 7,
        }),
      }
    : {};
  const participantMemoryTasks = {
    participant_memory_cleanup: createParticipantMemoryCleanupTask({
      db,
      ...(edition.deploymentMode === 'community'
        ? { communityOrganizationId: edition.organizationId }
        : {}),
      ...(options.participantMemoryRetention
        ? { retention: options.participantMemoryRetention }
        : {}),
    }),
    ...(mail?.invitationTokenKey
      ? {
          participant_memory_requests: createParticipantMemoryRequestsTask({
            db,
            tokenKey: mail.invitationTokenKey,
          }),
        }
      : {}),
  };
  const waitlistTasks = {
    waitlist_deadlines: createWaitlistDeadlineTask({
      db,
      ...(edition.deploymentMode === 'community'
        ? { communityOrganizationId: edition.organizationId }
        : {}),
    }),
  };
  const paymentTasks = options.payments
    ? {
        payment_refund_retry: createRefundRetryTask({
          db,
          provider: options.payments.provider,
          deploymentMode: edition.deploymentMode,
          ...(edition.deploymentMode === 'community'
            ? { communityOrganizationId: edition.organizationId }
            : {}),
          ...(options.payments.refundRetryAfterMs
            ? { retryAfterMs: options.payments.refundRetryAfterMs }
            : {}),
        }),
      }
    : {};
  const paymentReminderTasks = mail
    ? {
        payment_reminders: createPaymentRemindersTask({
          db,
          deploymentMode: edition.deploymentMode,
          canonicalOrigin: mail.canonicalOrigin,
          providerConfigured: Boolean(options.payments),
          ...(edition.deploymentMode === 'community'
            ? { communityOrganizationId: edition.organizationId }
            : {}),
        }),
      }
    : {};
  const mailTasks = mail
    ? {
        mail_outbox: createMailOutboxTask({
          ...tenant,
          ...(mail.ticketReplies ? { ticketReplies: mail.ticketReplies } : {}),
          repository: createMailOutboxRepository(db, {
            leaseMs: mail.leaseMs,
          }),
          mail: mail.provider,
          canonicalOrigin: mail.canonicalOrigin,
          ...(mail.invitationTokenKey
            ? { invitationTokenKey: mail.invitationTokenKey }
            : {}),
          ...(storage ? { storage } : {}),
        }),
      }
    : {};
  const staffEmailTasks = options.staffEmailCode
    ? {
        staff_email_code: createStaffEmailCodeTask({
          repository: createStaffEmailDeliveryRepository(db),
          mail: options.staffEmailCode.provider,
          openDelivery: createStaffEmailCodeCrypto(options.staffEmailCode.key)
            .openDelivery,
        }),
        staff_email_code_cleanup: createStaffEmailCodeCleanupTask({ db }),
      }
    : {};
  return {
    taskList: composeWorkerTasks(
      moduleTasks,
      artifactTasks,
      registrationUploadCleanupTasks,
      participantMemoryTasks,
      {
        event_retention: createEventRetentionTask({
          db,
          ...(storage ? { storage } : {}),
          ...(edition.deploymentMode === 'community'
            ? { communityOrganizationId: edition.organizationId }
            : {}),
        }),
      },
      waitlistTasks,
      paymentTasks,
      paymentReminderTasks,
      mailTasks,
      staffEmailTasks,
    ),
  };
}

export { createSetupLinkSender } from './setup-link.js';
export { createEntryRepository } from './entry-repository.js';
export {
  migrate,
  withOrganizationTransaction,
  createDatabase,
} from './database-service.js';
export { createEventConsentRepository } from './event-consent.js';
export { createPublicRegistrationService } from './public-registration-service.js';
export { createEntryConfirmationRepository } from './entry-confirmation.js';
export { ensureCommunityOrganization } from './organization.js';
export { emailTemplateVersions } from './mail-schema.js';
export { emailOutbox } from './mail-schema.js';
export { emailDeliveries } from './mail-schema.js';
export { createOrganizationRepository } from './organization.js';
export { createEventRepository, createEventSetupRepository } from './events.js';
export { createEventClassRepository } from './events.js';
export { createMembershipRepository } from './memberships.js';
export { createPersonRepository } from './people.js';
export { createVehicleRepository } from './people.js';
export { createEntryExportRepository } from './entry-repositories.js';
export { createInvoicePaymentRepository } from './payments/billing-payments.js';
export { createPaymentRecipientRepository } from './payments/billing-payments.js';
export { createEventClassPricingRepository } from './payments/billing-invoices.js';
export { createInvoiceRepository } from './payments/billing-invoices.js';
export type { MailOutboxExecutor } from './mail-outbox.js';
export type { NewMailOutboxMessage } from './mail-outbox.js';
export { enqueueMailOutbox } from './mail-outbox.js';
export { setOrganizationMailConfiguration } from './mail-templates.js';
export { getOrganizationMailConfiguration } from './mail-templates.js';
export { saveMailTemplateVersion } from './mail-templates.js';
export { createMailOutboxRepository } from './mail-outbox.js';
export type { RegistrationSettings } from './registration-settings.js';
export { createRegistrationSettingsRepository } from './registration-settings.js';
export { createRegistrationFormConfigRepository } from './registration-settings.js';
export type { PublicRegistrationPayload } from './registration-settings.js';
export { createEntryWorkflowRepository } from './entry-workflow.js';
export { createEntryStatusDimensionRepository } from './entry-status-dimensions.js';
export type { TimingMeasurementInput } from './timing-types.js';
export type { TimingMeasurementRecord } from './timing-types.js';
export type { TimingRepository } from './timing-types.js';
export type { TimingResultVersion } from './timing-types.js';
export { createTimingRepository } from './timing-repository.js';
export * from './schema/organization.js';
export * from './schema/entries.js';
export * from './schema/entry-audit.js';
export * from './schema/entry-change.js';
export * from './schema/status.js';
export * from './schema/billing.js';
export * from './schema/public-registration.js';
export * from './schema/forms.js';
export * from './schema/passengers.js';
export * from './schema/modules.js';

export { createModuleActivationRepository } from './module-activation.js';

export { createArtifactJobRepository } from './artifact-jobs.js';
export { createArtifactCleanupRepository } from './artifact-cleanup.js';
export { artifactJobs, artifactJobAudit } from './artifact-job-schema.js';

export type { Database } from './database.js';
export { createPostgresRegistrationRateLimiter } from './registration-rate-limits.js';
export { createPublicRegistrationRateLimitSettingsRepository } from './registration-rate-limit-settings.js';

/** Drizzle's database and transaction objects both satisfy this executor. */

/** Call with the caller's Drizzle transaction to atomically enqueue with domain writes. */

/** Tenant-scoped immutable workflow revisions with organization defaults and event overrides. */

/** Event-scoped status dimensions and audited per-entry status markers. */
export { createEntryDetailRepository } from './entry-detail.js';
export { createEntryChangeRepository } from './entry-change-requests.js';
export { createMessageRepository } from './messaging-repository.js';
export {
  messageCampaigns,
  messageCampaignRecipients,
  messageCampaignAudits,
  messageTemplates,
} from './messaging-schema.js';
export { createEntryDocumentsRepository } from './entry-documents.js';
export * from './schema/documents.js';

export { createOverviewRepository } from './event-overview.js';
export { createEntryAdminActionsRepository } from './entry-admin-actions.js';
export * from './schema/entry-admin.js';
export { createPassengerAdminRepository } from './passenger-admin.js';
export { createPassengerPublicRepository } from './passenger-public.js';
export { createRegistrationUploadCleanupRepository } from './registration-upload-cleanup.js';
export type { RegistrationUploadCleanupObject } from './registration-upload-cleanup.js';
export * from './schema/provider-payments.js';

export { createCheckoutRepository } from './payments/payment-checkouts.js';

export { createDriverPortalRepository } from './driver-portal.js';
export type { DriverPortalRepository } from './driver-portal.js';
export * from './schema/driver-portal.js';
export * from './schema/participant-access.js';

export * from './schema/start-numbers.js';
export { createStartNumberService } from './start-number-service.js';
export { advanceExpiredWaitlistOffers } from './waitlist-offer.js';

export { createPaymentRefundRepository } from './payments/payment-refunds.js';
export { createRefundIntentRepository } from './payments/payment-refund-intents.js';
export { loadPaymentSettings } from './payments/payment-settings.js';
export { createPaymentsAreaRepository } from './payments/payments-area-repository.js';
export { runAutomaticReminders } from './payments/payment-reminders.js';

export { createWorkbasketRepository } from './workbasket.js';

export {
  workbasketConfigurations,
  workbasketCache,
} from './schema/workbasket.js';

export * from './team-schema.js';
export * from './participant-memory-schema.js';
export { createParticipantMemoryRepository } from './participant-memory.js';
export { createParticipantMemoryCleanup } from './participant-memory-cleanup.js';
export { createParticipantMemoryRequestProcessor } from './participant-memory-requests.js';
export { refreshParticipantMemoryForGroup } from './participant-memory-capture.js';
export { deriveParticipantMemoryToken } from './participant-memory-token.js';
export { createTeamRepository } from './team.js';

export { deriveTeamInvitationToken } from './team-token.js';
export {
  configureParticipantAccessKey,
  participantAccessKey,
  deriveParticipantAccessToken,
  deriveParticipantStepUpCode,
  deriveParticipantEmailChangeCode,
} from './participant-access-key.js';

export { createPrintDocumentRepository } from './print-documents.js';
export * from './schema/print-documents.js';
export {
  createParticipantNotificationSettingsRepository,
  loadParticipantNotificationTemplate,
} from './participant-notification-settings.js';
export * from './staff-auth-schema.js';
export { createStaffAccountRepository } from './staff-accounts.js';
export { staffSessionPolicies } from './staff-session-policy-schema.js';
export { createStaffSessionPolicyRepository } from './staff-session-policy.js';
export { createStaffSessionRepository } from './staff-sessions.js';
export * from './staff-passkey-schema.js';
export { createStaffPasskeyRepository } from './staff-passkeys.js';

export { createStaffEmailCodeCrypto } from './staff-email-code-crypto.js';
export * from './staff-email-code-schema.js';
export {
  createStaffEmailCodeStore,
  cleanupStaffEmailCodes,
} from './staff-email-codes.js';

export { createStaffEmailDeliveryRepository } from './staff-email-delivery.js';
export type {
  StaffEmailDelivery,
  StaffEmailDeliveryRepository,
  StaffEmailDeliveryTransaction,
} from './staff-email-delivery.js';
export { eventLifecycleAudit } from './schema/event-lifecycle-audit.js';

export * from './event-retention-schema.js';
export * from './event-retention.js';
export { retentionAccountingIdentity } from './schema/retention-accounting.js';
export { expireLegalPersonalData } from './retention-accounting.js';
export { enableArchiveSystemOp } from './guards/archive-system-op.js';

export { createLegalTextRepository } from './legal-texts.js';
export type {
  LegalTextRepository,
  LegalTextRuntimeContext,
} from './legal-texts.js';
export { organizationLegalTexts } from './legal-text-schema.js';
export { createPostgresTicketRepository } from './tickets.js';
export { createTicketMailboxRepository } from './ticket-mailbox.js';

export { createTicketInboundRepository } from './ticket-inbound.js';
export { enqueueTicketReplyMail } from './ticket-outbound.js';

export * from './schema/participant-email-change.js';
export { createStaffPasswordCrypto } from './staff-password-crypto.js';
export { createStaffPasswordRepository } from './staff-passwords.js';
export { createStaffPasswordRecovery } from './staff-password-recovery.js';
export * from './staff-password-schema.js';
export { createSupportRequestSender } from './support-request.js';

export * from './duplicate-pairs.js';
export * from './team-event-schema.js';
export * from './schema/duplicate-pairs.js';

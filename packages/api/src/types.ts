import type { DriverPortalRepository } from '@nennbox/adapter-postgres';
import type { Hono } from 'hono';
import type {
  DeploymentMode,
  ExternalIdentity,
  Logger,
  MembershipBootstrap,
  MembershipRepository,
  ObjectStorageProvider,
  RequestContext,
  TenantRef,
  AdminEntryRepository,
  ArtifactJobRepository,
  PrintDocumentRepository,
  EntryAdminActionsRepository,
  EntryConfirmationRepository,
  EntryDetailRepository,
  EntryDocumentsRepository,
  EntryExportRepository,
  EntryStatusDimensionRepository,
  EntryWorkflowRepository,
  EventClassPricingRepository,
  EventClassRepository,
  EventRepository,
  EventSetupRepository,
  InvoicePaymentRepository,
  OrganizationRepository,
  OverviewRepository,
  PassengerAdminRepository,
  PassengerPublicRepository,
  PaymentRecipientRepository,
  CheckoutRepository,
  PaymentProvider,
  PaymentRefundRepository,
  RefundIntentRepository,
  CanonicalOrigin,
  ParticipantNotificationSettingsRepository,
} from '@nennbox/core';
import type { ModuleApiDeps } from './modules.js';
import type { RegistrationRateLimiter } from './rate-limit.js';
import type {
  EventConsentService,
  MessageService,
  PublicRegistrationService,
  RegistrationFormConfigService,
  RegistrationRateLimitSettings,
  RegistrationSettingsService,
} from './services.js';

export interface Authenticator {
  authenticate(request: Request): Promise<ExternalIdentity | null>;
}

export interface ContextResolvers {
  public(request: Request): Promise<RequestContext | null>;
  member(request: Request): Promise<RequestContext | null>;
}

/**
 * Dependencies every installation has. They are created from the database, so a
 * missing one is a wiring error that fails at startup, never an HTTP 404.
 */
export interface CoreApiDeps {
  config: import('./preview-mailbox.js').PreviewMailboxConfig & {
    deploymentMode: DeploymentMode;
    organizationId?: string;
    TRUSTED_PROXIES?: readonly string[];
    PUBLIC_REGISTRATION_ORG_LIMIT?: number;
    PUBLIC_REGISTRATION_EVENT_LIMIT?: number;
    PUBLIC_REGISTRATION_WINDOW_SECONDS?: number;
  };
  logger: Logger;
  organizations: OrganizationRepository;
  events: EventRepository;
  eventRetention: import('@nennbox/core').EventRetentionRepository;
  eventSetup: EventSetupRepository;
  classes: EventClassRepository;
  pricing: EventClassPricingRepository;
  eventConsents: EventConsentService;
  entries: AdminEntryRepository;
  entryDetails: EntryDetailRepository;
  duplicatePairs: import('@nennbox/core').DuplicatePairRepository;
  entryChanges: import('@nennbox/core').EntryChangeRepository;
  entryAdminActions: EntryAdminActionsRepository;
  entryWorkflows: EntryWorkflowRepository;
  entryStatusDimensions: EntryStatusDimensionRepository;
  entryExports: EntryExportRepository;
  entryConfirmations: EntryConfirmationRepository;
  entryDocuments: EntryDocumentsRepository;
  artifactJobs: ArtifactJobRepository;
  printDocuments: PrintDocumentRepository;
  overview: OverviewRepository;
  payments: InvoicePaymentRepository;
  paymentsArea: import('@nennbox/core').PaymentsAreaRepository;
  checkoutRepository?: CheckoutRepository;
  paymentProvider?: PaymentProvider;
  paymentRefunds?: PaymentRefundRepository;
  refundIntents?: RefundIntentRepository;
  paymentReturnOrigin?: CanonicalOrigin;
  paymentRecipients: PaymentRecipientRepository;
  messages: MessageService;
  registrationSettings: RegistrationSettingsService;
  participantNotificationSettings: ParticipantNotificationSettingsRepository;
  registrationFormConfigs: RegistrationFormConfigService;
  publicRegistrationRateLimits: RegistrationRateLimitSettings;
  /** Admin-only form read, independent of mail/payment availability. */
  registrationPreview?: Pick<PublicRegistrationService, 'getPreviewForm'>;
}

/** Public registration needs mail and a canonical origin; both come as one unit. */
export interface PublicRegistrationModule {
  service: PublicRegistrationService;
  rateLimiter: RegistrationRateLimiter;
}

/** Co-driver maintenance and the personal link; needs mail and a canonical origin like public registration. */
export interface PassengerModule {
  admin: PassengerAdminRepository;
  public: PassengerPublicRepository;
}

export interface RuntimeBootstrapConfig {
  helpLinks?: import('@nennbox/contracts').HelpLinks;
  configurationVersion: string;
  branding?: {
    logoUrl?: string | null;
    primaryColor?: string;
    accentColor?: string;
    eventImageUrl?: string | null;
  };
  legalLinks?: { label: string; href: string }[];
  capabilities?: string[];
}

/**
 * Inputs that depend on the edition or the operator's configuration. Routes that
 * need one of them are registered only when it is present.
 */
export interface EditionApiDeps {
  /** Operator opt-in; recipient is never accepted from the browser. */
  support?: {
    enabled(context: RequestContext): Promise<boolean>;
    send(
      context: RequestContext,
      input: { subject: string; message: string },
    ): Promise<202 | 403 | 429 | 503>;
  };
  sendSetupLink?: (context: RequestContext) => Promise<number>;
  ticketMailbox?: import('@nennbox/core').TicketMailboxRepository;
  tickets?: import('@nennbox/core').TicketRepository;
  canonicalOrigin?: CanonicalOrigin;
  /** Explicit Community-only opt-in; omitted by default. */
  staffEmailCode?: import('./staff-auth.js').StaffEmailCodeHttp;
  team?: import('@nennbox/core').TeamRepository;
  workbasket?: import('@nennbox/core').WorkbasketRepository;
  startNumbers?: import('@nennbox/core').StartNumberService;
  /** Documents, exports, uploads, and message attachments need object storage. */
  objectStorage?: ObjectStorageProvider;
  publicRegistration?: PublicRegistrationModule;
  passengers?: PassengerModule;
  driverPortal?: DriverPortalRepository;
  legalTexts?: import('@nennbox/adapter-postgres').LegalTextRepository;
  participantMemory?: import('@nennbox/core').ParticipantMemoryRepository;
  authenticator?: Authenticator;
  memberships?: MembershipRepository;
  bootstrap?: MembershipBootstrap;
  oidcClient?: { issuerUrl: string; clientId: string; redirectUri: string };
  runtimeBootstrap?: RuntimeBootstrapConfig;
  /**
   * Capabilities that depend on the organization (for example `mail.delivery`).
   * Resolved per request for the runtime bootstrap, never once at startup.
   */
  organizationCapabilities?: (tenant: TenantRef) => Promise<readonly string[]>;
  /** Optional event modules (ADR 0004): registry, activation store, entitlements, routes. */
  modules?: ModuleApiDeps;
  /** Server-owned context resolvers for multi-tenant assemblies. */
  contextResolvers?: ContextResolvers;
  /** One explicit route mount point for trusted, operator-owned code. */
  mountAdditionalRoutes?: (app: Hono, contexts: ContextResolvers) => void;
}

/** Self-hosting helpers: test mail, domain status, instance identity (Docker distribution). */
export interface SelfHostingDeps {
  /** Random per-process value; the domain check compares it to prove the domain leads here. */
  instanceId: string;
  /** `NENNBOX_DOMAIN`: shown read-only, changed only in the operator's `.env`. */
  domain?: string | undefined;
  canonicalBaseUrl?: string | undefined;
  /** Optional public IPv4/IPv6 addresses of the server (`NENNBOX_SERVER_IP`). */
  serverAddresses?: readonly string[];
  /** Connect here instead of the domain's own address (hairpin NAT, tests). */
  probeAddress?: string | undefined;
  mailTest?: import('./self-hosting/smtp-test.js').SmtpTestSender;
  resolver?: import('./self-hosting/domain-check.js').DomainResolver;
  probe?: import('./self-hosting/domain-check.js').DomainProbe;
}

export type ApiDeps = CoreApiDeps &
  EditionApiDeps & { selfHosting?: SelfHostingDeps };

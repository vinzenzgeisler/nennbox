import { createLegalTextRepository } from '@nennbox/adapter-postgres';
import type { Hono } from 'hono';
import {
  createPostgresTicketRepository,
  createTicketMailboxRepository,
  createStaffEmailCodeCrypto,
  createStaffEmailCodeStore,
  createStaffSessionRepository,
  createArtifactJobRepository,
  createPrintDocumentRepository,
  createEntryAdminActionsRepository,
  createEntryConfirmationRepository,
  createEntryDetailRepository,
  createEntryChangeRepository,
  createEntryDocumentsRepository,
  createEntryExportRepository,
  createEntryRepository,
  createEntryStatusDimensionRepository,
  createEntryWorkflowRepository,
  createEventClassPricingRepository,
  createEventClassRepository,
  createEventConsentRepository,
  createEventRepository,
  createEventRetentionRepository,
  createEventSetupRepository,
  createInvoicePaymentRepository,
  createPaymentsAreaRepository,
  createCheckoutRepository,
  createPaymentRefundRepository,
  createRefundIntentRepository,
  createMembershipRepository,
  createTeamRepository,
  createParticipantMemoryRepository,
  createMessageRepository,
  createModuleActivationRepository,
  createOrganizationRepository,
  createOverviewRepository,
  createPassengerAdminRepository,
  createPassengerPublicRepository,
  createDriverPortalRepository,
  createPaymentRecipientRepository,
  createPostgresRegistrationRateLimiter,
  createPublicRegistrationRateLimitSettingsRepository,
  createPublicRegistrationService,
  createRegistrationFormConfigRepository,
  createRegistrationSettingsRepository,
  createParticipantNotificationSettingsRepository,
  createStartNumberService,
  createWorkbasketRepository,
  createTimingRepository,
  type Database,
} from '@nennbox/adapter-postgres';
import {
  createStaffEmailCodeService,
  consoleLogger,
  createModuleRegistry,
  resolveCanonicalOrigin,
  type CanonicalOrigin,
  type Logger,
  type MembershipBootstrap,
  type ModuleEntitlements,
  type ObjectStorageProvider,
  type OrganizationMail,
  type TenantRef,
  type PaymentProvider,
} from '@nennbox/core';
import { createApp } from './app.js';
import type { RegistrationRateLimiter } from './rate-limit.js';
import { timingModule } from './timing-module.js';
import { installTimingRoutes } from './timing.js';
import type {
  ApiDeps,
  Authenticator,
  ContextResolvers,
  SelfHostingDeps,
} from './types.js';

/** One fixed, server-configured organization; members authenticate through OIDC. */
export interface CommunityEdition {
  readonly deploymentMode: 'community';
  readonly organizationId: string;
  readonly authentication?: {
    readonly authenticator: Authenticator;
    readonly bootstrap: MembershipBootstrap;
  };
}

/** Many organizations; the assembly resolves the tenant for every request. */
export interface CloudEdition {
  readonly deploymentMode: 'cloud';
  readonly contexts: ContextResolvers;
  readonly authenticator?: Authenticator;
}

export type ProductEdition = CommunityEdition | CloudEdition;

export interface ProductApiOptions {
  readonly db: Database;
  readonly staffEmailCode?: {
    key: string;
    canonicalOrigin: string;
    setupToken?: string;
  };
  readonly invitationTokenKey?: string;
  readonly invitationLifetime?: import('@nennbox/core').InvitationLifetime;
  readonly participantMemoryRetention?: import('@nennbox/core').ParticipantMemoryRetention;
  readonly edition: ProductEdition;
  readonly objectStorage?: ObjectStorageProvider;
  /**
   * Verified origin per organization. Public registration, verification mails and
   * resume links need it; an organization without an origin cannot use them.
   */
  readonly canonicalOrigin?: CanonicalOrigin;
  /**
   * Per-organization mail identity. Present when the deployment delivers mail; the
   * `mail.delivery` capability is resolved from it for each organization.
   */
  readonly mail?: OrganizationMail;
  /** Shared limiter for public registration; Community defaults to the Postgres one. */
  readonly registrationRateLimiter?: RegistrationRateLimiter;
  readonly logger?: Logger;
  readonly paymentProvider?: PaymentProvider;
  readonly paymentReturnOrigin?: CanonicalOrigin;
  readonly entitlements?: ModuleEntitlements;
  readonly oidcClient?: ApiDeps['oidcClient'];
  /** Docker distribution: test mail, domain status, instance identity. */
  readonly legalTextContext?: import('@nennbox/adapter-postgres').LegalTextRuntimeContext;
  readonly selfHosting?: SelfHostingDeps;
  readonly rateLimits?: Pick<
    ApiDeps['config'],
    | 'TRUSTED_PROXIES'
    | 'PUBLIC_REGISTRATION_ORG_LIMIT'
    | 'PUBLIC_REGISTRATION_EVENT_LIMIT'
    | 'PUBLIC_REGISTRATION_WINDOW_SECONDS'
  >;
}

function editionDeps(
  edition: ProductEdition,
): Pick<
  ApiDeps,
  'config' | 'contextResolvers' | 'authenticator' | 'bootstrap'
> {
  if (edition.deploymentMode === 'cloud')
    return {
      config: { deploymentMode: 'cloud' },
      contextResolvers: edition.contexts,
      ...(edition.authenticator
        ? { authenticator: edition.authenticator }
        : {}),
    };
  return {
    config: {
      deploymentMode: 'community',
      organizationId: edition.organizationId,
    },
    ...(edition.authentication ?? {}),
  };
}

async function mailDeliveryAvailable(
  tenant: TenantRef,
  mail: OrganizationMail | undefined,
  canonicalOrigin: CanonicalOrigin | undefined,
): Promise<boolean> {
  if (!mail || !canonicalOrigin) return false;
  const [configuration, origin] = await Promise.all([
    mail.configuration(tenant),
    resolveCanonicalOrigin(canonicalOrigin, tenant),
  ]);
  return configuration !== null && origin !== null;
}

/**
 * Builds the complete product API from the database and the edition's ports.
 * Community and Cloud assemblies share this composition; they differ only in the
 * options they pass (tenant resolution, storage, entitlements, rate limiting).
 */
export function createProductApi(options: ProductApiOptions): Hono {
  const { db, edition, objectStorage, canonicalOrigin, mail } = options;
  const edit = editionDeps(edition);
  const timingRepository = createTimingRepository(db);
  const publicRegistration =
    mail && canonicalOrigin
      ? {
          service: createPublicRegistrationService(db, { canonicalOrigin }),
          rateLimiter:
            options.registrationRateLimiter ??
            createPostgresRegistrationRateLimiter(db),
        }
      : undefined;
  const passengers =
    mail && canonicalOrigin
      ? {
          admin: createPassengerAdminRepository(db, { canonicalOrigin }),
          public: createPassengerPublicRepository(db),
        }
      : undefined;
  return createApp({
    ...edit,
    ...(options.staffEmailCode
      ? {
          staffEmailCode: (() => {
            const crypto = createStaffEmailCodeCrypto(
              options.staffEmailCode.key,
            );
            const now = () => new Date();
            return {
              canonicalOrigin: options.staffEmailCode.canonicalOrigin,
              service: createStaffEmailCodeService({
                store: createStaffEmailCodeStore(db),
                crypto,
                now,
              }),
              sessions: createStaffSessionRepository(db),
              admission: createPostgresRegistrationRateLimiter(db),
              ...(options.staffEmailCode.setupToken
                ? { setupToken: options.staffEmailCode.setupToken }
                : {}),
              clientKey: crypto.clientKey,
              now,
            };
          })(),
        }
      : {}),
    config: { ...edit.config, ...options.rateLimits },
    logger: options.logger ?? consoleLogger,
    tickets: createPostgresTicketRepository(db),
    ticketMailbox: createTicketMailboxRepository(db),
    organizations: createOrganizationRepository(db),
    legalTexts: createLegalTextRepository(db, {
      ...options.legalTextContext,
      stripeEnabled: Boolean(options.paymentProvider),
    }),
    events: createEventRepository(db),
    eventRetention: createEventRetentionRepository(db),
    eventSetup: createEventSetupRepository(db),
    entryExports: createEntryExportRepository(db),
    overview: createOverviewRepository(db),
    entryConfirmations: createEntryConfirmationRepository(db),
    artifactJobs: createArtifactJobRepository(db),
    printDocuments: createPrintDocumentRepository(db),
    ...(canonicalOrigin ? { canonicalOrigin } : {}),
    ...(objectStorage ? { objectStorage } : {}),
    classes: createEventClassRepository(db),
    registrationSettings: createRegistrationSettingsRepository(db),
    participantNotificationSettings:
      createParticipantNotificationSettingsRepository(db),
    startNumbers: createStartNumberService(db),
    workbasket: createWorkbasketRepository(db),
    registrationFormConfigs: createRegistrationFormConfigRepository(db),
    entryWorkflows: createEntryWorkflowRepository(db),
    entryStatusDimensions: createEntryStatusDimensionRepository(db),
    eventConsents: createEventConsentRepository(db),
    publicRegistrationRateLimits:
      createPublicRegistrationRateLimitSettingsRepository(db),
    ...(publicRegistration ? { publicRegistration } : {}),
    ...(passengers ? { passengers } : {}),
    ...(mail && canonicalOrigin
      ? { driverPortal: createDriverPortalRepository(db, canonicalOrigin) }
      : {}),
    memberships: createMembershipRepository(db),
    ...(mail && canonicalOrigin && options.invitationTokenKey
      ? {
          participantMemory: createParticipantMemoryRepository(db, {
            tokenKey: options.invitationTokenKey,
            canonicalOrigin,
            ...(options.participantMemoryRetention
              ? { retention: options.participantMemoryRetention }
              : {}),
          }),
        }
      : {}),
    team: createTeamRepository(db, {
      ...(options.invitationTokenKey
        ? { tokenKey: options.invitationTokenKey }
        : {}),
      ...(canonicalOrigin ? { canonicalOrigin } : {}),
      ...(options.invitationLifetime
        ? { lifetime: options.invitationLifetime }
        : {}),
    }),
    payments: createInvoicePaymentRepository(db),
    paymentsArea: createPaymentsAreaRepository(db, {
      providerConfigured: Boolean(options.paymentProvider),
    }),
    ...(options.paymentReturnOrigin
      ? { paymentReturnOrigin: options.paymentReturnOrigin }
      : {}),
    ...(options.paymentProvider
      ? {
          checkoutRepository: createCheckoutRepository(db),
          paymentRefunds: createPaymentRefundRepository(db),
          refundIntents: createRefundIntentRepository(db),
          paymentProvider: options.paymentProvider,
        }
      : {}),
    entryDetails: createEntryDetailRepository(db),
    entryChanges: createEntryChangeRepository(db),
    entryAdminActions: createEntryAdminActionsRepository(db),
    paymentRecipients: createPaymentRecipientRepository(db),
    pricing: createEventClassPricingRepository(db),
    entries: createEntryRepository(db),
    messages: createMessageRepository(db, objectStorage, canonicalOrigin),
    entryDocuments: createEntryDocumentsRepository(db),
    // Optional event modules are registered statically here (ADR 0004). Community
    // activates everything locally; Cloud supplies its entitlement port.
    modules: {
      registry: createModuleRegistry([timingModule]),
      activations: createModuleActivationRepository(db),
      ...(options.entitlements ? { entitlements: options.entitlements } : {}),
      routes: {
        timing: (router) => installTimingRoutes(router, timingRepository),
      },
      publicReads: {
        timing: (context, eventId) =>
          timingRepository.latestPublished(context, eventId),
      },
    },
    runtimeBootstrap: {
      configurationVersion: '1',
    },
    organizationCapabilities: async (tenant) =>
      (await mailDeliveryAvailable(tenant, mail, canonicalOrigin))
        ? ['mail.delivery']
        : [],
    ...(options.oidcClient ? { oidcClient: options.oidcClient } : {}),
    ...(options.selfHosting ? { selfHosting: options.selfHosting } : {}),
  });
}

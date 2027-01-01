import { installAdminEventScope } from './admin-event-scope.js';
import { registerPreviewMailboxRoutes } from './routes/preview-mailbox.js';
import { registerSupportRoutes } from './routes/support.js';
import { previewMailboxUrl } from './preview-mailbox.js';
import { registerLegalTextRoutes } from './routes/legal-texts.js';
import { ticketFailure } from './routes/ticket-failure.js';
import { registerTicketRoutes } from './routes/tickets.js';
import { registerTicketMailboxRoutes } from './routes/ticket-mailbox.js';
import { guardEventMutations } from './routes/event-mutation-guard.js';
import { registerStaffSessionSettingsRoutes } from './routes/staff-session-settings.js';
import { registerStaffAuthRoutes } from './routes/staff-auth.js';
import { isStaffSetupOpen } from './routes/staff-setup.js';
import { createStaffCookieAuthenticator } from './staff-auth.js';
import { registerTeamRoutes } from './routes/team.js';
import { registerInvitationInfoRoute } from './routes/invitation-info.js';
import { registerParticipantMemoryRoutes } from './routes/participant-memory.js';
import { registerParticipantMemoryManageRoute } from './routes/participant-memory-manage.js';
import { registerParticipantMemoryAdminRoutes } from './routes/participant-memory-admin.js';
import { registerDriverPortalRoutes } from './routes/driver-portal.js';
import { registerDuplicatePairRoutes } from './routes/duplicate-pairs.js';
import { registerEntryChangeRoutes } from './routes/entry-changes.js';
import { Hono } from 'hono';
import { ArchivedEventError, isSecureStaffOrigin } from '@nennbox/core';
import { requestBodyLimit } from './request-body-limit.js';
import { createContextResolvers } from './context-resolvers.js';
import { createOriginGuard } from './origin-guard.js';
import { createPublicRegistrationRouteDeps } from './registration-budget.js';
import { installModules } from './modules.js';
import { registerEntriesRoutes } from './routes/entries.js';
import { registerEventsRoutes } from './routes/events.js';
import { registerMessageRoutes } from './routes/messages.js';
import { registerPaymentsAreaRoutes } from './routes/payments-area.js';
import { registerParticipantNotificationSettingsRoutes } from './routes/participant-notification-settings.js';
import { registerOrganizationRoutes } from './routes/organization.js';
import { registerSelfHostingRoutes } from './routes/self-hosting.js';
import {
  registerPassengerAdminRoutes,
  registerPassengerPublicRoutes,
} from './routes/passengers.js';
import {
  registerPaymentsRoutes,
  registerPaymentProviderRoutes,
} from './routes/payments.js';
import { registerPaymentClientRoutes } from './routes/payment-client.js';
import { registerPaymentRefundRoutes } from './routes/payment-refunds.js';
import { registerPublicRegistrationRoutes } from './routes/public-registration.js';
import {
  registerPublicEventFormRoute,
  registerPublicFormRoute,
} from './routes/registration-assets.js';
import {
  registerRegistrationResumeRoutes,
  registerRegistrationRoutes,
} from './routes/registration.js';
import { registerRuntimeBootstrapRoute } from './routes/runtime-bootstrap.js';
import { createMemberGuard } from './routes/guard.js';
import type { ApiRoutesContext } from './routes/context.js';
import { registerStorageRoutes } from './storage-routes.js';
import type { ApiDeps } from './types.js';

/** Fails at startup for edition inputs that cannot work together. */
function assertEditionWiring(deps: ApiDeps): void {
  if (deps.staffEmailCode) {
    if (
      deps.config.deploymentMode !== 'community' ||
      deps.contextResolvers ||
      !deps.memberships ||
      !isSecureStaffOrigin(deps.staffEmailCode.canonicalOrigin)
    )
      throw new Error(
        'Staff email-code HTTP requires Community membership and a canonical HTTPS (or loopback HTTP) origin',
      );
  }
  if (deps.team && !deps.memberships)
    throw new Error('Team requires per-request membership resolution');
  if (deps.config.deploymentMode === 'community' && !deps.config.organizationId)
    throw new Error('Community mode requires a configured organization');
  if (
    deps.config.deploymentMode === 'cloud' &&
    deps.publicRegistration &&
    deps.publicRegistration.rateLimiter.persistence !== 'shared'
  )
    throw new Error(
      'Cloud public registration requires shared persistent rate-limit storage',
    );
}

/**
 * Registers the routes of every module whose dependencies are present. Core
 * dependencies are mandatory in the type; edition inputs (storage, public
 * registration, event modules) decide which optional routes exist.
 */
export { createApiLegalTextRepository } from './legal-texts.js';

export function createApp(deps: ApiDeps) {
  const previewMailbox = Boolean(
    previewMailboxUrl(deps.config, deps.config.deploymentMode),
  );
  assertEditionWiring(deps);
  if (deps.staffEmailCode)
    deps = {
      ...deps,
      authenticator: createStaffCookieAuthenticator(
        deps.staffEmailCode,
        deps.authenticator,
      ),
    };
  const app = new Hono();
  app.use('*', requestBodyLimit);
  app.use('*', async (c, next) => {
    await next();
    c.header(
      'Content-Security-Policy',
      "default-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
    );
    c.header('X-Content-Type-Options', 'nosniff');
    c.header('Referrer-Policy', 'no-referrer');
    c.header('X-Frame-Options', 'DENY');
    if (new URL(c.req.url).protocol === 'https:')
      c.header(
        'Strict-Transport-Security',
        'max-age=31536000; includeSubDomains',
      );
  });
  app.onError((error, c) => {
    if (error instanceof ArchivedEventError)
      return c.json({ error: 'Archived event is read-only' }, 409);
    if (/^\/(admin|public\/driver-portal)\/tickets(?:\/|$)/.test(c.req.path)) {
      const failure = ticketFailure(c, error);
      if (failure) return failure;
    }
    deps.logger.error('Request failed', { errorName: error.name });
    return c.json({ error: 'Internal Server Error' }, 500);
  });
  app.notFound((c) => c.json({ error: 'Not found' }, 404));
  app.get('/health', (c) => c.json({ status: 'ok' }));
  const unresolved = createContextResolvers(deps);
  // One membership snapshot per request, shared by middleware, guards and modules.
  const members = new WeakMap<
    Request,
    Promise<import('@nennbox/core').RequestContext | null>
  >();
  const contexts = {
    ...unresolved,
    member: (request: Request) => {
      let pending = members.get(request);
      if (!pending) {
        pending = unresolved.member(request);
        members.set(request, pending);
      }
      return pending;
    },
  };
  installAdminEventScope(app, contexts.member, deps.events);
  const routes: ApiRoutesContext = {
    app,
    deps,
    resolvePublicContext: contexts.public,
    requireMember: guardEventMutations(
      createMemberGuard(contexts.member),
      deps,
    ),
    originGuard: createOriginGuard({
      trustedProxies: deps.config.TRUSTED_PROXIES ?? [],
      canonicalOrigin: deps.canonicalOrigin,
      resolveTenant: contexts.public,
    }),
    mode: contexts.mode,
    communityOrganizationId: contexts.communityOrganizationId,
  };
  const registration = deps.publicRegistration
    ? createPublicRegistrationRouteDeps(
        deps.config,
        deps.publicRegistration.service,
        deps.publicRegistration.rateLimiter,
      )
    : undefined;
  registerPreviewMailboxRoutes(routes);
  registerTicketRoutes(routes, registration);
  registerStaffAuthRoutes(routes);
  registerStaffSessionSettingsRoutes(routes);
  registerRuntimeBootstrapRoute(routes);
  app.get('/auth/config', async (c) =>
    c.json({
      oidc: deps.oidcClient ?? null,
      ...(previewMailbox ? { previewMailbox: true } : {}),
      ...(deps.staffEmailCode ? { session: true } : {}),
      ...((await isStaffSetupOpen(deps)) ? { setup: true } : {}),
    }),
  );
  registerOrganizationRoutes(routes);
  registerSupportRoutes(routes);
  registerLegalTextRoutes(routes);
  registerTicketMailboxRoutes(routes);
  registerSelfHostingRoutes(routes);
  registerParticipantNotificationSettingsRoutes(routes);
  registerTeamRoutes(routes);
  registerInvitationInfoRoute(routes, registration);
  registerParticipantMemoryAdminRoutes(routes);
  registerEventsRoutes(routes);
  registerEntriesRoutes(routes);
  registerEntryChangeRoutes(routes);
  registerDuplicatePairRoutes(routes);
  registerPassengerAdminRoutes(routes);
  registerMessageRoutes(routes);
  registerPaymentsRoutes(routes);
  registerPaymentsAreaRoutes(routes);
  registerPaymentProviderRoutes(routes);
  registerPaymentClientRoutes(routes);
  registerPaymentRefundRoutes(routes);
  registerRegistrationRoutes(routes);
  if (registration) {
    registerPublicRegistrationRoutes(routes, registration);
    registerPassengerPublicRoutes(routes, registration);
    registerDriverPortalRoutes(routes, registration);
    registerParticipantMemoryRoutes(routes, registration);
    registerParticipantMemoryManageRoute(routes);
    registerPublicFormRoute(routes, registration.service);
    registerRegistrationResumeRoutes(routes, registration);
  } else registerPublicEventFormRoute(routes);
  if (deps.objectStorage)
    registerStorageRoutes(routes, deps.objectStorage, registration);
  if (deps.modules)
    installModules(app, deps.modules, contexts.member, contexts.public);
  deps.mountAdditionalRoutes?.(app, {
    public: contexts.public,
    member: contexts.member,
  });
  return app;
}

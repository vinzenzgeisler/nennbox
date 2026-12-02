import { serve } from '@hono/node-server';
import {
  createDatabase,
  createMembershipRepository,
  ensureCommunityOrganization,
  getOrganizationMailConfiguration,
  migrate,
} from '@nennbox/adapter-postgres';
import { staticCanonicalOrigin } from '@nennbox/core';
import { randomBytes } from 'node:crypto';
import { loadConfig } from './config.js';
import {
  createCommunityIdentity,
  createCommunityObjectStorage,
} from './community-providers.js';
import { createProductApi } from './product.js';
import { createStripePaymentProvider } from '@nennbox/adapter-stripe';

const config = loadConfig(process.env);
await migrate(config.DATABASE_URL);
const { db } = await createDatabase(config.DATABASE_URL);
const organization = await ensureCommunityOrganization(db, {
  slug: config.COMMUNITY_ORGANIZATION_SLUG,
  name: config.COMMUNITY_ORGANIZATION_NAME,
  timezone: config.COMMUNITY_ORGANIZATION_TIMEZONE,
  locale: config.COMMUNITY_ORGANIZATION_LOCALE,
});
const identity = await createCommunityIdentity(config);
// First start: the operator proves ownership with a setup token (ADR 0006 §4).
// It lives in memory only and stops working once any membership exists.
let setupToken: string | undefined;
if (
  config.STAFF_EMAIL_CODE_ENABLED === 'true' &&
  (await createMembershipRepository(db).hasNoMembers?.(organization.id))
) {
  setupToken = config.SETUP_TOKEN ?? randomBytes(24).toString('base64url');
  const link = `${config.CANONICAL_BASE_URL}/setup#token=${setupToken}`;
  console.log(
    config.SETUP_TOKEN
      ? `NENNBOX first-start setup: open ${config.CANONICAL_BASE_URL}/setup and enter the configured SETUP_TOKEN.`
      : `NENNBOX first-start setup: open ${link}`,
  );
}
const objectStorage = createCommunityObjectStorage(config);
const app = createProductApi({
  ...(config.CANONICAL_BASE_URL
    ? { paymentReturnOrigin: staticCanonicalOrigin(config.CANONICAL_BASE_URL) }
    : {}),
  ...(config.STRIPE_SECRET_KEY &&
  config.STRIPE_WEBHOOK_SECRET &&
  config.STRIPE_PUBLISHABLE_KEY
    ? {
        paymentProvider: createStripePaymentProvider({
          secretKey: config.STRIPE_SECRET_KEY,
          webhookSecret: config.STRIPE_WEBHOOK_SECRET,
          publishableKey: config.STRIPE_PUBLISHABLE_KEY,
          ...(config.STRIPE_API_BASE_URL
            ? { apiBaseUrl: config.STRIPE_API_BASE_URL }
            : {}),
        }),
      }
    : {}),
  db,
  ...(config.STAFF_EMAIL_CODE_ENABLED === 'true'
    ? {
        staffEmailCode: {
          key: config.STAFF_EMAIL_CODE_KEY!,
          canonicalOrigin: config.CANONICAL_BASE_URL!,
          ...(setupToken ? { setupToken } : {}),
        },
      }
    : {}),
  ...(config.TEAM_INVITATION_TOKEN_KEY
    ? { invitationTokenKey: config.TEAM_INVITATION_TOKEN_KEY }
    : {}),
  participantMemoryRetention: {
    defaultDays: config.PARTICIPANT_MEMORY_RETENTION_DEFAULT_DAYS,
    minimumDays: config.PARTICIPANT_MEMORY_RETENTION_MINIMUM_DAYS,
    maximumDays: config.PARTICIPANT_MEMORY_RETENTION_MAXIMUM_DAYS,
  },
  invitationLifetime: {
    defaultSeconds: config.TEAM_INVITATION_DEFAULT_SECONDS,
    minimumSeconds: config.TEAM_INVITATION_MINIMUM_SECONDS,
    maximumSeconds: config.TEAM_INVITATION_MAXIMUM_SECONDS,
  },
  edition: {
    deploymentMode: 'community',
    organizationId: organization.id,
    ...(identity
      ? {
          authentication: {
            authenticator: identity.authenticator,
            bootstrap: identity.bootstrap,
          },
        }
      : {}),
  },
  ...(objectStorage ? { objectStorage } : {}),
  ...(config.CANONICAL_BASE_URL
    ? { canonicalOrigin: staticCanonicalOrigin(config.CANONICAL_BASE_URL) }
    : {}),
  ...(config.mailEnabled
    ? {
        mail: {
          configuration: (tenant) =>
            getOrganizationMailConfiguration(db, tenant.organizationId),
        },
      }
    : {}),
  ...(identity ? { oidcClient: identity.oidcClient } : {}),
  rateLimits: {
    TRUSTED_PROXIES: config.TRUSTED_PROXIES,
    PUBLIC_REGISTRATION_ORG_LIMIT: config.PUBLIC_REGISTRATION_ORG_LIMIT,
    PUBLIC_REGISTRATION_EVENT_LIMIT: config.PUBLIC_REGISTRATION_EVENT_LIMIT,
    PUBLIC_REGISTRATION_WINDOW_SECONDS:
      config.PUBLIC_REGISTRATION_WINDOW_SECONDS,
  },
});
serve({ fetch: app.fetch, port: config.PORT, hostname: '127.0.0.1' });

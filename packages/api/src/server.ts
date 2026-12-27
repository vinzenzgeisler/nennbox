import { rm } from 'node:fs/promises';
import { join } from 'node:path';
import { serve } from '@hono/node-server';
import {
  createDatabase,
  createMembershipRepository,
  organizations,
  ensureCommunityOrganization,
  getOrganizationMailConfiguration,
  migrate,
} from '@nennbox/adapter-postgres';
import { eq } from 'drizzle-orm';
import { createSmtpDeploymentMailProvider } from '@nennbox/adapter-smtp';
import { staticCanonicalOrigin } from '@nennbox/core';
import { randomBytes, randomUUID } from 'node:crypto';
import { testMailContent } from './self-hosting/smtp-test.js';
import { loadConfig } from './config.js';
import {
  createCommunityIdentity,
  createCommunityObjectStorage,
} from './community-providers.js';
import { createProductApi } from './product.js';
import { createStripePaymentProvider } from '@nennbox/adapter-stripe';

const config = loadConfig(process.env);
for (const warning of config.configWarnings)
  console.warn(`NENNBOX: ${warning}`);
try {
  await migrate(config.DATABASE_URL);
} catch (error) {
  // A failed migration must stop the start cleanly and name the cause without the
  // connection string; the previous version keeps running (`docker compose up -d`).
  console.error(
    `NENNBOX: database migration failed: ${error instanceof Error ? error.message : 'unknown error'}`,
  );
  process.exit(1);
}
const { db } = await createDatabase(config.DATABASE_URL);
const organization = await ensureCommunityOrganization(db, {
  slug: config.COMMUNITY_ORGANIZATION_SLUG,
  name: config.COMMUNITY_ORGANIZATION_NAME,
  timezone: config.COMMUNITY_ORGANIZATION_TIMEZONE,
  locale: config.COMMUNITY_ORGANIZATION_LOCALE,
});
const identity = await createCommunityIdentity(config);
// First start: the operator proves ownership with a setup token (ADR 0006 §4).
// With SETUP_TOKEN set (always so in the Docker distribution) it is the generated secret
// from the data volume; otherwise a random value kept in memory. Either way it stops
// working once any membership exists.
const cleanupSetupToken = () =>
  rm(join(process.env.NENNBOX_DATA_DIR ?? '/data', 'secrets', 'SETUP_TOKEN'), {
    force: true,
  });
const setupOpen = await createMembershipRepository(db).hasNoMembers?.(
  organization.id,
);
if (!setupOpen) await cleanupSetupToken();
let setupToken: string | undefined;
if (config.STAFF_EMAIL_CODE_ENABLED === 'true' && setupOpen) {
  setupToken = config.SETUP_TOKEN ?? randomBytes(24).toString('base64url');
  const link = `${config.CANONICAL_BASE_URL}/setup#token=${setupToken}`;
  console.log(
    config.SETUP_TOKEN
      ? `NENNBOX first-start setup: open ${config.CANONICAL_BASE_URL}/setup and enter the configured SETUP_TOKEN.`
      : `NENNBOX first-start setup: open ${link}`,
  );
}
const objectStorage = createCommunityObjectStorage(config);
const smtp =
  config.MAIL_PROVIDER === 'smtp' && config.SMTP_HOST && config.SMTP_FROM
    ? createSmtpDeploymentMailProvider({
        host: config.SMTP_HOST,
        port: config.SMTP_PORT ?? 0,
        secure: config.SMTP_SECURE === 'true',
        allowInsecure: config.SMTP_ALLOW_INSECURE === 'true',
        from: config.SMTP_FROM,
        ...(config.SMTP_USER
          ? { user: config.SMTP_USER, password: config.SMTP_PASSWORD ?? '' }
          : {}),
      })
    : undefined;
const app = createProductApi({
  previewMailbox: config,
  legalTextContext: {
    smtpProvider: config.SMTP_HOST ?? 'Nicht konfiguriert',
    hostingOperator: organization.name,
    ...(config.TICKET_IMAP_HOST
      ? {
          imapHost: config.TICKET_IMAP_HOST,
          imapOrganizationId:
            config.TICKET_IMAP_ORGANIZATION_ID ?? organization.id,
          imapMailbox: config.TICKET_IMAP_MAILBOX ?? 'INBOX',
        }
      : {}),
  },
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
  helpLinks: {
    documentation: config.NENNBOX_HELP_DOCUMENTATION_URL,
    issues: config.NENNBOX_HELP_ISSUES_URL,
    repository: config.NENNBOX_HELP_REPOSITORY_URL,
    releases: config.NENNBOX_HELP_RELEASES_URL,
  },
  ...(config.SUPPORT_EMAIL ? { supportEmail: config.SUPPORT_EMAIL } : {}),
  ...(config.STAFF_EMAIL_CODE_ENABLED === 'true'
    ? {
        staffEmailCode: {
          key: config.STAFF_EMAIL_CODE_KEY!,
          onSetupComplete: cleanupSetupToken,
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
  selfHosting: {
    instanceId: randomUUID(),
    domain: config.NENNBOX_DOMAIN,
    canonicalBaseUrl: config.CANONICAL_BASE_URL,
    serverAddresses: (config.NENNBOX_SERVER_IP ?? '')
      .split(',')
      .map((value) => value.trim())
      .filter(Boolean),
    probeAddress: config.NENNBOX_DOMAIN_PROBE_ADDRESS,
    ...(smtp
      ? {
          mailTest: {
            send: async ({ to, locale }) => {
              const [current] = await db
                .select({ name: organizations.name })
                .from(organizations)
                .where(eq(organizations.id, organization.id));
              const content = testMailContent(
                locale,
                current?.name ?? organization.name,
              );
              await smtp.send({
                to,
                ...content,
                idempotencyKey: randomUUID(),
              });
            },
          },
        }
      : {}),
  },
  rateLimits: {
    TRUSTED_PROXIES: config.TRUSTED_PROXIES,
    PUBLIC_REGISTRATION_ORG_LIMIT: config.PUBLIC_REGISTRATION_ORG_LIMIT,
    PUBLIC_REGISTRATION_EVENT_LIMIT: config.PUBLIC_REGISTRATION_EVENT_LIMIT,
    PUBLIC_REGISTRATION_WINDOW_SECONDS:
      config.PUBLIC_REGISTRATION_WINDOW_SECONDS,
  },
});
serve({ fetch: app.fetch, port: config.PORT, hostname: config.HOST });

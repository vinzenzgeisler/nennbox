import { previewMailboxUrl } from './preview-mailbox.js';
import { z } from 'zod';
import { resolveStripeSecretFiles } from '@nennbox/adapter-stripe';
import { mailConfigSchema, validateMailConfig } from '@nennbox/contracts';
import { compileTrustedProxyList } from './rate-limit.js';
import {
  clampParticipantMemoryRetention,
  isSecureStaffOrigin,
  parseDeploymentMode,
} from '@nennbox/core';
import { healthResponseSchema, HelpLinksSchema } from '@nennbox/contracts';

export function health(version: string) {
  return healthResponseSchema.parse({ status: 'ok', version });
}

export function deploymentModeFromConfig(configured: string) {
  return parseDeploymentMode(configured);
}

const configSchema = z.object({
  NENNBOX_STAGE: z.string().optional(),
  NENNBOX_PREVIEW_MAILBOX_URL: z.string().optional(),
  DEPLOYMENT_MODE: z.literal('community'),
  DATABASE_URL: z.string().url(),
  STAFF_EMAIL_CODE_ENABLED: z.enum(['true', 'false']).default('false'),
  SUPPORT_EMAIL: z.string().trim().email().max(254).optional(),
  NENNBOX_HELP_DOCUMENTATION_URL: HelpLinksSchema.shape.documentation,
  NENNBOX_HELP_ISSUES_URL: HelpLinksSchema.shape.issues,
  NENNBOX_HELP_REPOSITORY_URL: HelpLinksSchema.shape.repository,
  NENNBOX_HELP_RELEASES_URL: HelpLinksSchema.shape.releases,
  /** First-administrator proof; 32–200 URL-safe characters, matching SetupPage. Generated at start when unset. */
  SETUP_TOKEN: z
    .string()
    .regex(/^[A-Za-z0-9_-]{32,200}$/)
    .optional(),
  STAFF_EMAIL_CODE_KEY: z
    .string()
    .regex(/^[a-f0-9]{64}$/i)
    .optional(),
  COMMUNITY_ORGANIZATION_SLUG: z.string().min(1),
  COMMUNITY_ORGANIZATION_NAME: z.string().min(1),
  COMMUNITY_ORGANIZATION_TIMEZONE: z.string().refine((value) => {
    try {
      new Intl.DateTimeFormat('en', { timeZone: value });
      return true;
    } catch {
      return false;
    }
  }),
  COMMUNITY_ORGANIZATION_LOCALE: z.string().refine((value) => {
    try {
      return Intl.getCanonicalLocales(value).length === 1;
    } catch {
      return false;
    }
  }),
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  /** Listen address. Loopback by default; the container image sets 0.0.0.0 behind its own network. */
  HOST: z.string().min(1).default('127.0.0.1'),
  /** Docker distribution: the public host name Caddy serves. Shown read-only in Settings. */
  NENNBOX_DOMAIN: z.string().optional(),
  /** Optional comma-separated public IPv4/IPv6 addresses of this server for the DNS check. */
  NENNBOX_SERVER_IP: z.string().optional(),
  /** Optional: connect the domain check here instead of the domain's own address. */
  NENNBOX_DOMAIN_PROBE_ADDRESS: z.string().optional(),
  TRUSTED_PROXIES: z.string().default(''),
  PUBLIC_REGISTRATION_ORG_LIMIT: z.coerce
    .number()
    .int()
    .min(1)
    .max(100_000)
    .default(60),
  PUBLIC_REGISTRATION_EVENT_LIMIT: z.coerce
    .number()
    .int()
    .min(1)
    .max(100_000)
    .default(8),
  PUBLIC_REGISTRATION_WINDOW_SECONDS: z.coerce
    .number()
    .int()
    .min(1)
    .max(86_400)
    .default(60),
  ...mailConfigSchema.shape,
  TICKET_IMAP_HOST: z.string().optional(),
  TICKET_IMAP_ORGANIZATION_ID: z.string().uuid().optional(),
  TICKET_IMAP_MAILBOX: z.string().optional(),
  STORAGE_PROVIDER: z.enum(['disabled', 'local', 's3']).default('disabled'),
  STORAGE_LOCAL_ROOT: z.string().optional(),
  STORAGE_S3_BUCKET: z.string().optional(),
  STORAGE_S3_REGION: z.string().optional(),
  STORAGE_S3_ENDPOINT: z.string().url().optional(),
  STORAGE_S3_ACCESS_KEY_ID: z.string().optional(),
  STORAGE_S3_SECRET_ACCESS_KEY: z.string().optional(),
  TEAM_INVITATION_TOKEN_KEY: z
    .string()
    .regex(/^[a-f0-9]{64}$/i)
    .optional(),
  TEAM_INVITATION_DEFAULT_SECONDS: z.coerce
    .number()
    .int()
    .positive()
    .default(604800),
  TEAM_INVITATION_MINIMUM_SECONDS: z.coerce
    .number()
    .int()
    .positive()
    .default(3600),
  TEAM_INVITATION_MAXIMUM_SECONDS: z.coerce
    .number()
    .int()
    .positive()
    .default(2592000),
  PARTICIPANT_MEMORY_RETENTION_DEFAULT_DAYS: z.coerce
    .number()
    .int()
    .min(1)
    .default(730),
  PARTICIPANT_MEMORY_RETENTION_MINIMUM_DAYS: z.coerce
    .number()
    .int()
    .min(1)
    .default(365),
  PARTICIPANT_MEMORY_RETENTION_MAXIMUM_DAYS: z.coerce
    .number()
    .int()
    .min(1)
    .default(1095),
  OIDC_PROVIDER: z.enum(['disabled', 'oidc']).default('disabled'),
  OIDC_ISSUER_URL: z.string().optional(),
  OIDC_AUDIENCE: z.string().optional(),
  OIDC_CLIENT_ID: z.string().optional(),
  OIDC_REDIRECT_URI: z.string().url().optional(),
  OIDC_BOOTSTRAP_SUBJECT: z.string().optional(),
  OIDC_BOOTSTRAP_EMAIL: z.string().email().optional(),
  STRIPE_SECRET_KEY: z.string().optional(),
  STRIPE_WEBHOOK_SECRET: z.string().optional(),
  STRIPE_PUBLISHABLE_KEY: z
    .string()
    .regex(/^pk_(test|live)_/)
    .optional(),
  STRIPE_API_BASE_URL: z.string().url().optional(),
});

export function loadConfig(rawEnv: NodeJS.ProcessEnv) {
  previewMailboxUrl(rawEnv, rawEnv.DEPLOYMENT_MODE ?? '');
  const env = resolveStripeSecretFiles(rawEnv);
  const parsed = configSchema.safeParse(env);
  if (!parsed.success) {
    const names = [
      ...new Set(
        parsed.error.issues.map((i) => String(i.path[0] ?? 'configuration')),
      ),
    ];
    throw new Error(`Invalid configuration variables: ${names.join(', ')}`);
  }
  const mailConfig = validateMailConfig(env);
  if (
    parsed.data.STAFF_EMAIL_CODE_ENABLED === 'true' &&
    (!parsed.data.STAFF_EMAIL_CODE_KEY ||
      parsed.data.MAIL_PROVIDER !== 'smtp' ||
      !isSecureStaffOrigin(parsed.data.CANONICAL_BASE_URL ?? ''))
  )
    throw new Error(
      'Staff email-code requires SMTP, HTTPS canonical origin and STAFF_EMAIL_CODE_KEY',
    );
  if (parsed.data.OIDC_PROVIDER === 'oidc') {
    const d = parsed.data;
    if (
      !d.OIDC_ISSUER_URL ||
      !d.OIDC_AUDIENCE ||
      !d.OIDC_CLIENT_ID ||
      !d.OIDC_REDIRECT_URI ||
      Boolean(d.OIDC_BOOTSTRAP_SUBJECT) === Boolean(d.OIDC_BOOTSTRAP_EMAIL)
    )
      throw new Error(
        'Invalid configuration variables: OIDC_ISSUER_URL, OIDC_AUDIENCE, OIDC_CLIENT_ID, OIDC_REDIRECT_URI, OIDC_BOOTSTRAP_SUBJECT or OIDC_BOOTSTRAP_EMAIL',
      );
    try {
      const issuer = new URL(d.OIDC_ISSUER_URL);
      if (
        !['https:', 'http:'].includes(issuer.protocol) ||
        issuer.username ||
        issuer.password
      )
        throw new Error();
    } catch {
      throw new Error('Invalid configuration variables: OIDC_ISSUER_URL');
    }
  }
  if (
    parsed.data.STORAGE_PROVIDER === 'local' &&
    !parsed.data.STORAGE_LOCAL_ROOT
  )
    throw new Error('Invalid configuration variables: STORAGE_LOCAL_ROOT');
  if (parsed.data.STORAGE_PROVIDER === 's3' && !parsed.data.STORAGE_S3_BUCKET)
    throw new Error('Invalid configuration variables: STORAGE_S3_BUCKET');
  if (
    Boolean(parsed.data.STORAGE_S3_ACCESS_KEY_ID) !==
    Boolean(parsed.data.STORAGE_S3_SECRET_ACCESS_KEY)
  )
    throw new Error(
      'Invalid configuration variables: STORAGE_S3_ACCESS_KEY_ID, STORAGE_S3_SECRET_ACCESS_KEY',
    );
  // Online payment needs all three; a partial setup is an error, not "off".
  if (
    new Set([
      Boolean(parsed.data.STRIPE_SECRET_KEY),
      Boolean(parsed.data.STRIPE_WEBHOOK_SECRET),
      Boolean(parsed.data.STRIPE_PUBLISHABLE_KEY),
    ]).size > 1
  )
    throw new Error(
      'Invalid configuration variables: STRIPE_SECRET_KEY, STRIPE_WEBHOOK_SECRET, STRIPE_PUBLISHABLE_KEY',
    );
  if (
    /(^|\.)example\.(org|com|net)\.?$/i.test(
      parsed.data.NENNBOX_DOMAIN?.trim() ?? '',
    )
  )
    throw new Error(
      'Invalid configuration variables: NENNBOX_DOMAIN (replace the example domain)',
    );
  const trustedProxyAddresses = parsed.data.TRUSTED_PROXIES.split(',')
    .map((address) => address.trim())
    .filter(Boolean);
  try {
    compileTrustedProxyList(trustedProxyAddresses);
  } catch {
    throw new Error('Invalid configuration variables: TRUSTED_PROXIES');
  }
  // Out-of-range retention values are clamped into 365–1095 days with a warning
  // (never a start failure); the caller logs `configWarnings`.
  const retention = clampParticipantMemoryRetention(
    {
      defaultDays: parsed.data.PARTICIPANT_MEMORY_RETENTION_DEFAULT_DAYS,
      minimumDays: parsed.data.PARTICIPANT_MEMORY_RETENTION_MINIMUM_DAYS,
      maximumDays: parsed.data.PARTICIPANT_MEMORY_RETENTION_MAXIMUM_DAYS,
    },
    {
      defaultDays: 'PARTICIPANT_MEMORY_RETENTION_DEFAULT_DAYS',
      minimumDays: 'PARTICIPANT_MEMORY_RETENTION_MINIMUM_DAYS',
      maximumDays: 'PARTICIPANT_MEMORY_RETENTION_MAXIMUM_DAYS',
    },
  );
  return {
    ...parsed.data,
    PARTICIPANT_MEMORY_RETENTION_DEFAULT_DAYS: retention.bounds.defaultDays,
    PARTICIPANT_MEMORY_RETENTION_MINIMUM_DAYS: retention.bounds.minimumDays,
    PARTICIPANT_MEMORY_RETENTION_MAXIMUM_DAYS: retention.bounds.maximumDays,
    configWarnings: [
      ...retention.warnings,
      ...(parsed.data.MAIL_PROVIDER === 'smtp' &&
      parsed.data.CANONICAL_BASE_URL &&
      !parsed.data.TEAM_INVITATION_TOKEN_KEY
        ? [
            'TEAM_INVITATION_TOKEN_KEY is not set: participants get no personal links and no step-up codes by mail (and no team invitations). Set 64 hex characters, the same value for API and worker.',
          ]
        : []),
    ],
    TRUSTED_PROXIES: trustedProxyAddresses,
    ...mailConfig,
    mailEnabled:
      parsed.data.MAIL_PROVIDER === 'smtp' &&
      Boolean(parsed.data.CANONICAL_BASE_URL),
    storageEnabled: parsed.data.STORAGE_PROVIDER !== 'disabled',
    deploymentMode: parseDeploymentMode(parsed.data.DEPLOYMENT_MODE),
  };
}

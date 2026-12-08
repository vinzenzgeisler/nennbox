import { run } from 'graphile-worker';
import { and, eq } from 'drizzle-orm';
import { createDatabase, organizations } from '@nennbox/adapter-postgres';
import { createSmtpDeploymentMailProvider } from '@nennbox/adapter-smtp';
import {
  createStripePaymentProvider,
  resolveStripeSecretFiles,
} from '@nennbox/adapter-stripe';
import { validateMailConfig } from '@nennbox/contracts';
import { staticCanonicalOrigin } from '@nennbox/core';
import { createProductWorker, type ProductWorkerEdition } from './product.js';
import { readStorageConfiguration } from './community-storage.js';
import { parseRegistrationUploadRetentionDays } from './registration-upload-cleanup.js';
import { parseParticipantMemoryRetention } from './participant-memory-cleanup.js';

import { readTicketMailConfig } from './ticket-mail-config.js';
import { startTicketMailRuntime } from './ticket-mail-runtime.js';

const env = process.env;
const ticketMail = readTicketMailConfig(env);
if (
  env.TEAM_INVITATION_TOKEN_KEY &&
  !/^[a-f0-9]{64}$/i.test(env.TEAM_INVITATION_TOKEN_KEY)
)
  throw new Error('Invalid TEAM_INVITATION_TOKEN_KEY');
const databaseUrl = env.DATABASE_URL;
if (!databaseUrl) throw new Error('DATABASE_URL is required');
const mode = env.DEPLOYMENT_MODE;
if (mode !== 'community' && mode !== 'cloud')
  throw new Error('Invalid DEPLOYMENT_MODE');
const mailConfig = validateMailConfig(env);
const canonicalBaseUrl = mailConfig.CANONICAL_BASE_URL;
const smtpTimeoutMs = 30_000;
const leaseMs = Number(env.MAIL_OUTBOX_LEASE_MS ?? 300_000);
if (!Number.isSafeInteger(leaseMs) || leaseMs <= smtpTimeoutMs * 3)
  throw new Error('MAIL_OUTBOX_LEASE_MS must be greater than the SMTP timeout');
const smtp =
  mailConfig.MAIL_PROVIDER === 'smtp' && canonicalBaseUrl
    ? createSmtpDeploymentMailProvider({
        host: mailConfig.SMTP_HOST ?? '',
        port: mailConfig.SMTP_PORT ?? 0,
        secure: mailConfig.SMTP_SECURE === 'true',
        allowInsecure: mailConfig.SMTP_ALLOW_INSECURE === 'true',
        from: mailConfig.SMTP_FROM ?? '',
        ...(mailConfig.SMTP_USER
          ? {
              user: mailConfig.SMTP_USER,
              password: mailConfig.SMTP_PASSWORD ?? '',
            }
          : {}),
      })
    : undefined;
const staffEmailCodeEnabled = env.STAFF_EMAIL_CODE_WORKER_ENABLED === 'true';
if (
  env.STAFF_EMAIL_CODE_WORKER_ENABLED &&
  !['true', 'false'].includes(env.STAFF_EMAIL_CODE_WORKER_ENABLED)
)
  throw new Error('Invalid STAFF_EMAIL_CODE_WORKER_ENABLED');
if (
  staffEmailCodeEnabled &&
  (mode !== 'community' || !smtp || !env.STAFF_EMAIL_CODE_KEY)
)
  throw new Error(
    'Staff email worker requires Community mode, SMTP and STAFF_EMAIL_CODE_KEY',
  );
console.info(
  `Mail delivery capability: ${smtp ? 'enabled' : 'disabled (SMTP or CANONICAL_BASE_URL is not fully configured)'}`,
);
const stripeEnv = resolveStripeSecretFiles(env);
if (
  new Set([
    Boolean(stripeEnv.STRIPE_SECRET_KEY),
    Boolean(stripeEnv.STRIPE_WEBHOOK_SECRET),
    Boolean(stripeEnv.STRIPE_PUBLISHABLE_KEY),
  ]).size > 1
)
  throw new Error(
    'Invalid configuration variables: STRIPE_SECRET_KEY, STRIPE_WEBHOOK_SECRET, STRIPE_PUBLISHABLE_KEY',
  );
// Single-account provider: Community only. Cloud supplies an account-aware provider.
const paymentProvider =
  mode === 'community' &&
  stripeEnv.STRIPE_SECRET_KEY &&
  stripeEnv.STRIPE_WEBHOOK_SECRET &&
  stripeEnv.STRIPE_PUBLISHABLE_KEY
    ? createStripePaymentProvider({
        secretKey: stripeEnv.STRIPE_SECRET_KEY,
        webhookSecret: stripeEnv.STRIPE_WEBHOOK_SECRET,
        publishableKey: stripeEnv.STRIPE_PUBLISHABLE_KEY,
        ...(stripeEnv.STRIPE_API_BASE_URL
          ? { apiBaseUrl: stripeEnv.STRIPE_API_BASE_URL }
          : {}),
      })
    : undefined;
const refundRetryAfterMs = Number(env.PAYMENT_REFUND_RETRY_AFTER_MS ?? 600_000);
if (!Number.isSafeInteger(refundRetryAfterMs) || refundRetryAfterMs < 60_000)
  throw new Error(
    'PAYMENT_REFUND_RETRY_AFTER_MS must be at least 60000 milliseconds',
  );
const { db, pool } = await createDatabase(databaseUrl);
const storage = readStorageConfiguration(env);

async function readEdition(): Promise<ProductWorkerEdition> {
  if (mode === 'cloud') return { deploymentMode: 'cloud' };
  const slug = env.COMMUNITY_ORGANIZATION_SLUG;
  if (!slug) throw new Error('COMMUNITY_ORGANIZATION_SLUG is required');
  const [organization] = await db
    .select({ id: organizations.id })
    .from(organizations)
    .where(
      and(eq(organizations.slug, slug), eq(organizations.status, 'active')),
    );
  if (!organization)
    throw new Error('Configured community organization is unavailable');
  return { deploymentMode: 'community', organizationId: organization.id };
}

const edition = await readEdition();
const ticketOrganizationId = ticketMail
  ? edition.deploymentMode === 'community'
    ? edition.organizationId
    : ticketMail.organizationId
  : undefined;
if (
  ticketMail &&
  (!ticketOrganizationId ||
    (edition.deploymentMode === 'community' &&
      ticketMail.organizationId &&
      ticketMail.organizationId !== ticketOrganizationId))
)
  throw new Error(
    'TICKET_IMAP_ORGANIZATION_ID must match an active mailbox tenant',
  );

const { taskList } = createProductWorker({
  db,
  edition,
  ...(canonicalBaseUrl
    ? { canonicalOrigin: staticCanonicalOrigin(canonicalBaseUrl) }
    : {}),
  ...(staffEmailCodeEnabled && smtp
    ? {
        staffEmailCode: { provider: smtp, key: env.STAFF_EMAIL_CODE_KEY! },
      }
    : {}),
  ...(storage ? { storage } : {}),
  ...(paymentProvider
    ? { payments: { provider: paymentProvider, refundRetryAfterMs } }
    : {}),
  registrationUploadRetentionDays: parseRegistrationUploadRetentionDays(
    env.REGISTRATION_UPLOAD_RETENTION_DAYS,
  ),
  participantMemoryRetention: parseParticipantMemoryRetention(env),
  ...(smtp && canonicalBaseUrl
    ? {
        mail: {
          provider: smtp,
          canonicalOrigin: staticCanonicalOrigin(canonicalBaseUrl),
          leaseMs,
          // Until a cloud webhook adapter exists only the mailbox tenant gets signed reply addresses.
          ...(ticketMail && ticketOrganizationId
            ? {
                ticketReplies: {
                  key: ticketMail.key,
                  domain: ticketMail.domain,
                  organizationId: ticketOrganizationId,
                },
              }
            : {}),
          ...(env.TEAM_INVITATION_TOKEN_KEY
            ? { invitationTokenKey: env.TEAM_INVITATION_TOKEN_KEY }
            : {}),
        },
      }
    : {}),
  onRejected: (task, reason) => console.warn(`Rejected job ${task}: ${reason}`),
});
const crontab = [
  ...(staffEmailCodeEnabled ? ['*/5 * * * * staff_email_code_cleanup'] : []),
  ...(storage
    ? [
        '*/5 * * * * registration_upload_cleanup',
        '*/5 * * * * artifact_cleanup',
      ]
    : []),
  '17 * * * * participant_memory_cleanup',
  '37 * * * * event_retention',
  ...(env.TEAM_INVITATION_TOKEN_KEY && smtp && canonicalBaseUrl
    ? ['* * * * * participant_memory_requests']
    : []),
  '* * * * * waitlist_deadlines',
  ...(smtp && canonicalBaseUrl ? ['*/15 * * * * payment_reminders'] : []),
  ...(paymentProvider ? ['*/5 * * * * payment_refund_retry'] : []),
];
const runner = await run({
  connectionString: databaseUrl,
  taskList,
  crontab: crontab.join('\n'),
});
const ticketRuntime =
  ticketMail && ticketOrganizationId
    ? startTicketMailRuntime(db, ticketMail, ticketOrganizationId)
    : undefined;
const stop = async () => {
  await ticketRuntime?.stop();
  await runner.stop();
  await pool.end();
};
process.once('SIGINT', () => void stop());
process.once('SIGTERM', () => void stop());

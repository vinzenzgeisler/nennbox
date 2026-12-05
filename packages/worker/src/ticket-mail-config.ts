import { readFileSync } from 'node:fs';
export interface TicketMailConfig {
  host: string;
  port: number;
  secure: boolean;
  user: string;
  password: string;
  mailbox: string;
  pollIntervalMs: number;
  organizationId?: string;
  domain: string;
  key: string;
  authservId: string;
}
export function readTicketMailConfig(
  env: Record<string, string | undefined>,
): TicketMailConfig | undefined {
  const keys = Object.keys(env).filter(
    (k) => k.startsWith('TICKET_IMAP_') || k.startsWith('TICKET_REPLY_'),
  );
  if (!keys.some((k) => env[k])) return undefined;
  const secret = (key: string) => {
    if (env[key] && env[key + '_FILE'])
      throw new Error('Configure only ' + key + ' or ' + key + '_FILE');
    return (
      env[key] ||
      (env[key + '_FILE']
        ? readFileSync(env[key + '_FILE']!, 'utf8').trim()
        : '')
    );
  };
  const host = env.TICKET_IMAP_HOST ?? '';
  const port = Number(env.TICKET_IMAP_PORT);
  const secure = env.TICKET_IMAP_TLS;
  const user = env.TICKET_IMAP_USER ?? '';
  const password = secret('TICKET_IMAP_PASSWORD');
  const key = secret('TICKET_REPLY_KEY');
  const domain = env.TICKET_REPLY_DOMAIN ?? '';
  const authservId = env.TICKET_IMAP_AUTHSERV_ID ?? '';
  if (!/^[a-z0-9.-]+$/i.test(authservId))
    throw new Error('TICKET_IMAP_AUTHSERV_ID is required');
  const pollIntervalMs = Number(env.TICKET_IMAP_POLL_INTERVAL_MS ?? 60000);
  const organizationId = env.TICKET_IMAP_ORGANIZATION_ID;
  if (
    !host ||
    !Number.isInteger(port) ||
    port < 1 ||
    port > 65535 ||
    !['true', 'false'].includes(secure ?? '') ||
    !user ||
    !password ||
    !/^[0-9a-f]{64}$/i.test(key) ||
    !/^[a-z0-9.-]+\.[a-z]{2,}$/i.test(domain) ||
    !Number.isSafeInteger(pollIntervalMs) ||
    pollIntervalMs < 10000 ||
    pollIntervalMs > 3600000 ||
    (organizationId && !/^[0-9a-f-]{36}$/i.test(organizationId))
  )
    throw new Error(
      'Invalid ticket mail configuration: TICKET_IMAP_HOST/PORT/TLS/USER/PASSWORD, TICKET_REPLY_KEY/DOMAIN, TICKET_IMAP_POLL_INTERVAL_MS/ORGANIZATION_ID',
    );
  return {
    host,
    port,
    secure: secure === 'true',
    user,
    password,
    key,
    domain,
    authservId,
    mailbox: env.TICKET_IMAP_MAILBOX || 'INBOX',
    pollIntervalMs,
    ...(organizationId ? { organizationId } : {}),
  };
}

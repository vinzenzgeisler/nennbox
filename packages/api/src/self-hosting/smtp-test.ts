/**
 * Test mail for the first-start assistant. The assistant sends one real message and
 * turns the transport failure into a stable code the UI can explain in plain words.
 */
export type SmtpTestFailure =
  | 'host_not_found'
  | 'connection_refused'
  | 'timeout'
  | 'tls'
  | 'auth'
  | 'sender_rejected'
  | 'recipient_rejected'
  | 'unknown';

export type SmtpTestResult =
  { ok: true } | { ok: false; code: SmtpTestFailure; detail?: string };

export interface SmtpTestSender {
  /** Sends the test message; rejects with the transport's own error. */
  send(input: { to: string; locale: 'de' | 'en' }): Promise<void>;
}

type TransportError = {
  code?: unknown;
  responseCode?: unknown;
  response?: unknown;
  command?: unknown;
  message?: unknown;
  cause?: unknown;
};

/** Walks the `cause` chain: the provider wraps the transport error. */
function chain(error: unknown): TransportError[] {
  const found: TransportError[] = [];
  let current: unknown = error;
  while (current && typeof current === 'object' && found.length < 5) {
    found.push(current as TransportError);
    current = (current as TransportError).cause;
  }
  return found;
}

const text = (value: unknown): string =>
  typeof value === 'string' ? value : '';

/** Never returns credentials: only the server's own reply text, shortened. */
function detailOf(errors: TransportError[]): string | undefined {
  for (const error of errors) {
    const reply = text(error.response) || text(error.message);
    const single = reply.replace(/\s+/g, ' ').trim();
    if (single && single !== 'Mail delivery failed')
      return single.slice(0, 200);
  }
  return undefined;
}

export function classifySmtpError(error: unknown): SmtpTestFailure {
  const errors = chain(error);
  const codes = errors.map((item) => text(item.code).toUpperCase());
  const responses = errors.map((item) =>
    typeof item.responseCode === 'number' ? item.responseCode : 0,
  );
  const messages = errors.map((item) => text(item.message).toLowerCase());
  if (codes.some((code) => code === 'ENOTFOUND' || code === 'EAI_AGAIN'))
    return 'host_not_found';
  if (codes.includes('ECONNREFUSED') || codes.includes('EHOSTUNREACH'))
    return 'connection_refused';
  if (
    codes.some((code) =>
      ['ETIMEDOUT', 'ESOCKETTIMEDOUT', 'ETIMEOUT'].includes(code),
    ) ||
    messages.some((message) => message.includes('timeout'))
  )
    return 'timeout';
  if (
    codes.some((code) => code === 'EAUTH') ||
    responses.some((code) => code === 535 || code === 534 || code === 530)
  )
    return 'auth';
  if (
    codes.some(
      (code) =>
        code.startsWith('ERR_SSL') ||
        code.startsWith('ERR_TLS') ||
        code === 'ETLS',
    ) ||
    messages.some(
      (message) =>
        message.includes('wrong version number') ||
        message.includes('ssl routines') ||
        message.includes('certificate') ||
        message.includes('starttls'),
    )
  )
    return 'tls';
  if (codes.includes('EENVELOPE')) {
    const env = errors.find(
      (item) => text(item.code).toUpperCase() === 'EENVELOPE',
    );
    return text(env?.command).toUpperCase().includes('RCPT')
      ? 'recipient_rejected'
      : 'sender_rejected';
  }
  if (errors.some((item) => text(item.command).toUpperCase() === 'RCPT TO'))
    return 'recipient_rejected';
  if (
    errors.some((item) => text(item.command).toUpperCase() === 'MAIL FROM') ||
    responses.some((code) => code === 550 || code === 553 || code === 554)
  )
    return 'sender_rejected';
  return 'unknown';
}

export async function runSmtpTest(
  sender: SmtpTestSender,
  input: { to: string; locale: 'de' | 'en' },
): Promise<SmtpTestResult> {
  try {
    await sender.send(input);
    return { ok: true };
  } catch (error) {
    const detail = detailOf(chain(error));
    return {
      ok: false,
      code: classifySmtpError(error),
      ...(detail ? { detail } : {}),
    };
  }
}

export const testMailContent = (locale: 'de' | 'en', clubName: string) =>
  locale === 'de'
    ? {
        subject: `NENNBOX: Testmail für ${clubName}`,
        text: `Diese Testmail bestätigt, dass NENNBOX über den eingetragenen SMTP-Server Mails verschicken kann.\n\nDu musst nichts weiter tun.`,
      }
    : {
        subject: `NENNBOX: test email for ${clubName}`,
        text: `This test email confirms that NENNBOX can send mail through the configured SMTP server.\n\nNo further action is needed.`,
      };

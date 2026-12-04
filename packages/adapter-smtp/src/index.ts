import nodemailer from 'nodemailer';
import type { Transporter } from 'nodemailer';
import type {
  DeploymentMailMessage,
  DeploymentMailProvider,
  MailProvider,
} from '@nennbox/core';
import { ProviderError } from '@nennbox/core';
export interface SmtpConfig {
  readonly host: string;
  readonly port: number;
  readonly secure: boolean;
  /**
   * Development only (Mailpit): permit a connection without STARTTLS. Without
   * this flag every non-implicit-TLS connection must upgrade via STARTTLS, so a
   * network attacker cannot strip it and read the credentials.
   */
  readonly allowInsecure?: boolean;
  readonly user?: string;
  readonly password?: string;
  readonly from: string;
}
export function createSmtpMailProvider(config: SmtpConfig): MailProvider {
  return createSmtpDeploymentMailProvider(config);
}

/** Same SMTP transport, without inventing a tenant for deployment identities. */
export function createSmtpDeploymentMailProvider(
  config: SmtpConfig,
): DeploymentMailProvider {
  if (
    !config.host.trim() ||
    !config.from.trim() ||
    config.port < 1 ||
    config.port > 65535
  )
    throw new ProviderError('not_configured', 'SMTP configuration is invalid');
  const auth =
    config.user || config.password
      ? { user: config.user ?? '', pass: config.password ?? '' }
      : undefined;
  if (auth && (!auth.user || !auth.pass))
    throw new ProviderError(
      'not_configured',
      'SMTP authentication configuration is incomplete',
    );
  const transport: Transporter = nodemailer.createTransport({
    host: config.host,
    port: config.port,
    secure: config.secure,
    // STARTTLS is mandatory unless the operator opted into plain SMTP for development.
    requireTLS: !config.secure && config.allowInsecure !== true,
    tls: { minVersion: 'TLSv1.2' },
    connectionTimeout: 30_000,
    greetingTimeout: 30_000,
    socketTimeout: 30_000,
    ...(auth ? { auth } : {}),
  });
  return {
    send: (message: DeploymentMailMessage) =>
      send(transport, config.from, message),
  };
}
async function send(
  transport: Transporter,
  from: string,
  message: DeploymentMailMessage,
): Promise<void> {
  try {
    await transport.sendMail({
      from: message.from ?? from,
      ...(message.replyTo ? { replyTo: message.replyTo } : {}),
      to: message.to,
      subject: message.subject,
      text: message.text,
      ...(message.html ? { html: message.html } : {}),
      ...(message.attachments?.length
        ? {
            attachments: message.attachments.map((attachment) => ({
              filename: attachment.filename,
              ...(attachment.contentId
                ? {
                    cid: attachment.contentId,
                    contentDisposition: 'inline' as const,
                  }
                : {}),
              content: Buffer.from(attachment.content),
              contentType: attachment.contentType,
            })),
          }
        : {}),
    });
  } catch (cause) {
    throw new ProviderError('unavailable', 'Mail delivery failed', { cause });
  }
}

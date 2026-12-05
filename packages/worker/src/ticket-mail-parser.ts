import { simpleParser } from 'mailparser';
import {
  INBOUND_MAIL_LIMITS,
  normalizeInboundMail,
  type ParsedInboundMail,
} from '@nennbox/core';
export async function parseTicketMail(
  source: Uint8Array,
  authservId?: string,
): Promise<ParsedInboundMail> {
  if (source.byteLength > INBOUND_MAIL_LIMITS.rawBytes)
    throw new Error('raw-too-large');
  const mail = await simpleParser(Buffer.from(source), {
    skipHtmlToText: true,
    skipTextToHtml: true,
    skipImageLinks: true,
    maxHtmlLengthToParse: INBOUND_MAIL_LIMITS.rawBytes,
  });
  // Do not ingest machine replies, attachments or html-only messages.
  if (
    mail.headers.get('auto-submitted') &&
    mail.headers.get('auto-submitted') !== 'no'
  )
    throw new Error('automatic-mail');
  if (mail.attachments.length) throw new Error('attachments-not-supported');
  if (mail.from?.value.length !== 1) throw new Error('ambiguous-sender');
  const values = [mail.to, mail.cc].flatMap((a) =>
    !a ? [] : Array.isArray(a) ? a : [a],
  );
  return normalizeInboundMail({
    messageId: mail.messageId ?? '',
    sender: mail.from.value[0]?.address ?? '',
    senderAuthenticated: trustedSenderAuthentication(
      mail.headerLines,
      authservId,
      mail.from.value[0]?.address ?? '',
    ),
    recipients: values.flatMap((a) => a.value.map((v) => v.address ?? '')),
    subject: mail.subject ?? '',
    text: mail.text ?? '',
  });
}

/** Only a provider that strips forged Authentication-Results for its own ID is trusted. */
function trustedSenderAuthentication(
  lines: readonly { key: string; line: string }[],
  authservId: string | undefined,
  sender: string,
): boolean {
  if (!authservId) return false;
  const results = lines
    .filter((h) => h.key.toLowerCase() === 'authentication-results')
    .map((h) =>
      h.line
        .replace(/\r?\n[ \t]+/g, ' ')
        .replace(/^[^:]+:/, '')
        .trim(),
    )
    .filter(
      (h) => h.split(';')[0]?.trim().toLowerCase() === authservId.toLowerCase(),
    );
  if (results.length !== 1) return false;
  return results[0]!.split(';').some((result) => {
    const match = /^\s*dmarc=pass\s+.*?header\.from=([^\s;()]+)/i.exec(result);
    return match?.[1]?.toLowerCase() === sender.split('@')[1]?.toLowerCase();
  });
}

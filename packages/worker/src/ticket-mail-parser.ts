import { simpleParser } from 'mailparser';
import {
  INBOUND_MAIL_LIMITS,
  InboundMailRejection,
  normalizeInboundMail,
  sanitizeInboundHeader,
  sanitizeInboundText,
  type ParsedInboundMail,
} from '@nennbox/core';
import { trustedDmarcPass } from './authentication-results.js';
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
    throw new InboundMailRejection('automatic-mail', info(mail));
  if (mail.attachments.length)
    throw new InboundMailRejection('attachments-not-supported', info(mail));
  // Mailparser reads the first From; a verifier may read another. Refuse the ambiguity.
  if (mail.headerLines.filter((h) => h.key === 'from').length > 1)
    throw new InboundMailRejection('ambiguous-sender', info(mail));
  if (mail.from?.value.length !== 1)
    throw new InboundMailRejection('ambiguous-sender', info(mail));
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

/** Header lines are in wire order (topmost first); NUL/C0 are removed before parsing. */
function trustedSenderAuthentication(
  lines: readonly { key: string; line: string }[],
  authservId: string | undefined,
  sender: string,
): boolean {
  return trustedDmarcPass(
    lines
      .filter((h) => h.key.toLowerCase() === 'authentication-results')
      .map((h) => sanitizeInboundText(h.line.replace(/^[^:]+:/, ''))),
    authservId,
    sender,
  );
}

/** Minimal sanitized context for a refused mail so the office can recognise it. */
function info(mail: {
  from?: { value: { address?: string }[] };
  subject?: string;
}): { sender?: string; subject: string } {
  const sender = sanitizeInboundHeader(mail.from?.value[0]?.address ?? '', 254);
  return {
    ...(/^[^\s<>@]+@[^\s<>@]+$/.test(sender)
      ? { sender: sender.toLowerCase() }
      : {}),
    subject: sanitizeInboundHeader(
      mail.subject ?? '',
      INBOUND_MAIL_LIMITS.subjectChars,
    ),
  };
}

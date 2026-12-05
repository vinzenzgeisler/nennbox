import {
  hasControlCharacter,
  sanitizeInboundHeader,
  stripInboundReply,
} from './inbound-mail-text.js';

/** Provider boundary: transport IDs are acknowledgements, never business identity. */
export interface InboundMailPort {
  poll(): AsyncIterable<{
    transportId: string;
    source: Uint8Array;
    oversized?: boolean;
  }>;
  acknowledge(transportId: string): Promise<void>;
  close(): Promise<void>;
}
export const INBOUND_MAIL_LIMITS = {
  rawBytes: 262144,
  textBytes: 32768,
  subjectChars: 200,
} as const;
export interface ParsedInboundMail {
  messageId: string;
  sender: string;
  /** True only when the configured trusted receiving MTA attests DMARC alignment. */
  senderAuthenticated?: boolean;
  recipients: string[];
  subject: string;
  text: string;
}
/** Raised for mail that is refused; carries only sanitized, length-limited sender/subject. */
export class InboundMailRejection extends Error {
  constructor(
    readonly code: string,
    readonly info: { sender?: string; subject?: string } = {},
  ) {
    super(code);
  }
}
const addressShape = /^[^\s<>@,;]+@[^\s<>@,;]+\.[^\s<>@,;]+$/;
const address = {
  test: (value: string) =>
    !hasControlCharacter(value) && addressShape.test(value),
};
/** Normalizes before any persistence: no control characters survive, limits are enforced. */
export function normalizeInboundMail(
  input: ParsedInboundMail,
): ParsedInboundMail {
  const subject = sanitizeInboundHeader(
    input.subject,
    INBOUND_MAIL_LIMITS.subjectChars,
  );
  const safeSender = address.test(input.sender)
    ? input.sender.toLowerCase().slice(0, 254)
    : undefined;
  const reject = (code: string): never => {
    throw new InboundMailRejection(code, {
      ...(safeSender ? { sender: safeSender } : {}),
      subject,
    });
  };
  const messageId = [...input.messageId]
    .filter(
      (char) => !hasControlCharacter(char) && !/[\u2028\u2029]/.test(char),
    )
    .join('')
    .trim();
  if (!/^<[^<>\s]{1,250}>$/.test(messageId)) reject('invalid-message-id');
  if (
    !address.test(input.sender) ||
    input.sender.length > 254 ||
    input.recipients.length > 30 ||
    !input.recipients.every((a) => a.length <= 254 && address.test(a))
  )
    reject('invalid-address');
  if (
    new TextEncoder().encode(input.text).length > INBOUND_MAIL_LIMITS.textBytes
  )
    reject('text-too-large');
  const text = stripInboundReply(input.text);
  if (!text) reject('empty-or-invalid-text');
  return {
    ...input,
    messageId,
    sender: input.sender.toLowerCase(),
    recipients: input.recipients.map((a) => a.toLowerCase()),
    subject,
    text,
  };
}

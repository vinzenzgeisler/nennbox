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
/** Strip only explicit quote/signature boundaries; ordinary prose is preserved. */
export function stripInboundReply(text: string): string {
  const lines = text.replace(/\r\n?/g, '\n').split('\n');
  const end = lines.findIndex(
    (line) =>
      /^\s*>/.test(line) ||
      /^-- $/.test(line) ||
      /^On .{1,300}wrote:\s*$/i.test(line) ||
      /^Am .{1,300}schrieb .{0,200}:\s*$/i.test(line) ||
      /^-{5,}\s*(Original Message|Ursprüngliche Nachricht)\s*-{5,}$/i.test(
        line,
      ),
  );
  return (end < 0 ? lines : lines.slice(0, end)).join('\n').trim();
}
export function normalizeInboundMail(
  input: ParsedInboundMail,
): ParsedInboundMail {
  if (!/^<[^<>\s\r\n]{1,250}>$/.test(input.messageId))
    throw new Error('invalid-message-id');
  const address = /^[^\s<>@,;]+@[^\s<>@,;]+\.[^\s<>@,;]+$/;
  if (
    !address.test(input.sender) ||
    input.recipients.length > 30 ||
    !input.recipients.every((a) => address.test(a))
  )
    throw new Error('invalid-address');
  if (
    new TextEncoder().encode(input.text).length > INBOUND_MAIL_LIMITS.textBytes
  )
    throw new Error('text-too-large');
  const text = stripInboundReply(input.text);
  if (!text || text.includes('\0')) throw new Error('empty-or-invalid-text');
  return {
    ...input,
    sender: input.sender.toLowerCase(),
    recipients: input.recipients.map((a) => a.toLowerCase()),
    subject: input.subject
      .replace(/[\r\n\u2028\u2029]/g, ' ')
      .slice(0, INBOUND_MAIL_LIMITS.subjectChars),
    text,
  };
}

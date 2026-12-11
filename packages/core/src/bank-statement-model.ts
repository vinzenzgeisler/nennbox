/** One credit (money received) of a bank statement. Debits are never imported. */
export interface BankStatementLine {
  /** Booking day, ISO date. */
  bookingDate: string;
  /** Integer cents, always > 0. */
  amountCents: number;
  currency: string;
  payerName: string | null;
  payerIban: string | null;
  /** Free-text purpose (Verwendungszweck) of the payment. */
  remittance: string;
  /** Structured creditor reference (RF…), when the bank reports it separately. */
  creditorReference: string | null;
  /** End-to-end or bank reference; informational only. */
  bankReference: string | null;
}

export type BankFileFormat = 'camt053' | 'csv';

export interface ParsedBankStatement {
  format: BankFileFormat;
  lines: BankStatementLine[];
  /** Debits, reversals, pending and zero entries that were not imported. */
  skipped: number;
}

export type BankFileErrorCode =
  | 'too_large'
  | 'empty'
  | 'unsupported'
  | 'invalid_xml'
  | 'forbidden_xml'
  | 'invalid_csv'
  | 'invalid_encoding'
  | 'too_many_lines'
  | 'invalid_amount'
  | 'invalid_date'
  | 'mapping_required'
  | 'no_credits';

/** A user-facing parse failure; the message is German and safe to show. */
export class BankFileError extends Error {
  constructor(
    readonly code: BankFileErrorCode,
    message: string,
  ) {
    super(message);
    this.name = 'BankFileError';
  }
}

export const BANK_FILE_LIMITS = {
  maxBytes: 2_000_000,
  maxLines: 5_000,
} as const;

/** Control characters (except whitespace, which is collapsed anyway) become spaces. */
const withoutControl = (value: string) =>
  Array.from(value, (char) => {
    const code = char.charCodeAt(0);
    return code < 32 || code === 127 ? ' ' : char;
  }).join('');

/** Collapses whitespace, strips control characters and bounds the length. */
export function cleanText(value: string, max: number): string {
  return withoutControl(value).replace(/\s+/g, ' ').trim().slice(0, max);
}

export function optionalText(
  value: string | null | undefined,
  max: number,
): string | null {
  const text = cleanText(value ?? '', max);
  return text || null;
}

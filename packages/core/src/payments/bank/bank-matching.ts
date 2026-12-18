import type { BankStatementLine } from './bank-statement-model.js';

/** An invoice the statement could pay (tenant- and event-scoped by the caller). */
export interface BankMatchCandidate {
  invoiceId: string;
  paymentReference: string;
  /** Name of the payer on the invoice. */
  payerName: string;
  currency: string;
  totalCents: number;
  /** Net money already received (payments minus refunds/corrections). */
  receivedCents: number;
  cancelled: boolean;
}

export type BankMatchConfidence = 'certain' | 'check' | 'none';

export type BankMatchReason =
  | 'reference_amount'
  | 'reference_partial'
  | 'reference_overpayment'
  | 'name_amount'
  | 'already_paid'
  | 'cancelled'
  | 'currency'
  | 'ambiguous'
  | 'no_match';

export interface BankProposal {
  confidence: BankMatchConfidence;
  reason: BankMatchReason;
  invoiceId: string | null;
  /** Open amount of the proposed invoice at the time of matching. */
  openCents: number | null;
  /** Whether confirming would book without exceeding the open amount. */
  bookable: boolean;
}

/** Upper-case letters and digits only: tolerant of spaces, hyphens and line breaks. */
export const referenceKey = (value: string) =>
  value.toUpperCase().replace(/[^A-Z0-9]/g, '');

const nameKey = (value: string) =>
  value
    .toLowerCase()
    .replace(/ß/g, 'ss')
    .replace(/[äöü]/g, (c) => ({ ä: 'ae', ö: 'oe', ü: 'ue' })[c] ?? c)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
const nameTokens = (value: string) =>
  nameKey(value)
    .split(/[^a-z0-9]+/)
    .filter((token) => token.length >= 2);

/** Both first and last name of the invoice payer occur in the bank's payer name, in any order. */
function sameName(invoicePayer: string, bankPayer: string | null): boolean {
  if (!bankPayer) return false;
  const wanted = nameTokens(invoicePayer);
  const have = new Set(nameTokens(bankPayer));
  return wanted.length >= 2 && wanted.every((token) => have.has(token));
}

const MIN_REFERENCE_LENGTH = 8;
const none = (reason: BankMatchReason): BankProposal => ({
  confidence: 'none',
  reason,
  invoiceId: null,
  openCents: null,
  bookable: false,
});

function judge(
  line: BankStatementLine,
  candidate: BankMatchCandidate,
  byReference: boolean,
): BankProposal {
  const open = candidate.totalCents - candidate.receivedCents;
  const proposal = (
    confidence: BankMatchConfidence,
    reason: BankMatchReason,
    bookable: boolean,
  ): BankProposal => ({
    confidence,
    reason,
    invoiceId: candidate.invoiceId,
    openCents: Math.max(open, 0),
    bookable,
  });
  if (candidate.cancelled) return proposal('none', 'cancelled', false);
  if (open <= 0) return proposal('none', 'already_paid', false);
  if (candidate.currency !== line.currency)
    return proposal('none', 'currency', false);
  if (line.amountCents === open)
    return proposal(
      byReference ? 'certain' : 'check',
      byReference ? 'reference_amount' : 'name_amount',
      true,
    );
  if (!byReference) return none('no_match');
  return line.amountCents < open
    ? proposal('check', 'reference_partial', true)
    : proposal('check', 'reference_overpayment', false);
}

/**
 * Proposes the invoice a credit belongs to; never books anything.
 * - certain: the invoice's payment reference is in the purpose and the amount is exactly the open amount.
 * - check: reference with another amount (partial payment, overpayment), or payer name plus exact open amount.
 * - none: no, an ambiguous, or an unusable match; the line stays for manual handling.
 */
export function matchBankLine(
  line: BankStatementLine,
  candidates: readonly BankMatchCandidate[],
): BankProposal {
  const text = referenceKey(
    `${line.creditorReference ?? ''} ${line.remittance}`,
  );
  const byReference = candidates.filter((candidate) => {
    const key = referenceKey(candidate.paymentReference);
    return key.length >= MIN_REFERENCE_LENGTH && text.includes(key);
  });
  if (byReference.length > 1) return none('ambiguous');
  if (byReference[0]) return judge(line, byReference[0], true);
  const byName = candidates.filter(
    (candidate) =>
      !candidate.cancelled &&
      candidate.currency === line.currency &&
      candidate.totalCents - candidate.receivedCents === line.amountCents &&
      sameName(candidate.payerName, line.payerName),
  );
  if (byName.length > 1) return none('ambiguous');
  return byName[0] ? judge(line, byName[0], false) : none('no_match');
}

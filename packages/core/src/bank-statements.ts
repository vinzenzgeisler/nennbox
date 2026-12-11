import type { RequestContext } from './context.js';
import type {
  BankFileFormat,
  BankStatementLine,
} from './bank-statement-model.js';
import type { BankProposal } from './bank-matching.js';

export type BankLineStatus = 'open' | 'booked' | 'ignored';

export interface BankLineView {
  id: string;
  importId: string;
  status: BankLineStatus;
  bookingDate: string;
  amountCents: number;
  currency: string;
  payerName: string | null;
  payerIban: string | null;
  remittance: string;
  proposal: BankProposal | null;
  /** Invoice shown for the proposal or the booking. */
  invoice: {
    id: string;
    paymentReference: string;
    payerName: string;
    openCents: number;
  } | null;
  paymentId: string | null;
  resolvedAt: string | null;
  ignoreReason: string | null;
}

export interface BankLineList {
  counts: {
    certain: number;
    check: number;
    none: number;
    booked: number;
    ignored: number;
  };
  /** Sum of the open lines; the money that arrived but is not booked yet. */
  openCents: number;
  items: BankLineView[];
  total: number;
}

export interface BankImportResult {
  importId: string;
  added: number;
  duplicates: number;
  skipped: number;
}

export type BankActionResult =
  | { ok: true; paymentId?: string }
  | {
      ok: false;
      reason:
        | 'not_found'
        | 'already_resolved'
        | 'invoice_closed'
        | 'exceeds_open'
        | 'currency_mismatch'
        | 'already_booked_elsewhere'
        | 'forbidden';
    };

export interface BankLineQuery {
  /** `certain`, `check`, `none` filter open lines by proposal. */
  bucket: 'certain' | 'check' | 'none' | 'booked' | 'ignored';
  limit: number;
  offset: number;
}

/**
 * Statement reconciliation (#287). Lines belong to one event of one tenant; the
 * adapter books only through the invoice ledger and only on explicit confirmation.
 */
export interface BankStatementRepository {
  /** How many of the hashes are already imported for this event. */
  knownCount(
    ctx: RequestContext,
    eventId: string,
    hashes: readonly string[],
  ): Promise<number | null>;
  importLines(
    ctx: RequestContext,
    eventId: string,
    input: {
      format: BankFileFormat;
      lines: readonly BankStatementLine[];
      hashes: readonly string[];
      skipped: number;
      actor: string;
    },
  ): Promise<BankImportResult | null>;
  list(
    ctx: RequestContext,
    eventId: string,
    query: BankLineQuery,
  ): Promise<BankLineList | null>;
  confirm(
    ctx: RequestContext,
    eventId: string,
    lineId: string,
    input: { invoiceId: string; actor: string },
  ): Promise<BankActionResult>;
  ignore(
    ctx: RequestContext,
    eventId: string,
    lineId: string,
    input: { reason: string; actor: string },
  ): Promise<BankActionResult>;
  /** Puts an ignored line back to open; booked lines are final (corrections go through the ledger). */
  reopen(
    ctx: RequestContext,
    eventId: string,
    lineId: string,
    actor: string,
  ): Promise<BankActionResult>;
}

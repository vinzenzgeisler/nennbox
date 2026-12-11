import type { RequestContext } from './context.js';
import type { BankTransaction, CsvColumnMapping, MatchConfidence, PaymentMatch } from './payment-matching.js';

export interface ImportedPayment {
  id: string;
  bookingHash: string;
  bookingDate: string;
  amountCents: number;
  currency: string;
  confidence: MatchConfidence;
  reason: string;
  entryId: string | null;
  registrationGroupId: string | null;
  paymentKind: PaymentMatch['paymentKind'];
  state: 'pending' | 'confirmed' | 'ignored';
}

export interface PaymentReconciliationRepository {
  candidates(ctx: RequestContext, eventId: string): Promise<import('./payment-matching.js').PaymentCandidate[]>;
  saveImport(ctx: RequestContext, eventId: string, format: 'camt053' | 'csv', rows: readonly { transaction: BankTransaction; match: PaymentMatch }[]): Promise<{ importId: string; rows: ImportedPayment[] }>;
  list(ctx: RequestContext, eventId: string): Promise<ImportedPayment[]>;
  setAssignment(ctx: RequestContext, bookingId: string, entryId: string | null, registrationGroupId: string | null): Promise<ImportedPayment | null>;
  setState(ctx: RequestContext, bookingId: string, state: 'confirmed' | 'ignored'): Promise<ImportedPayment | null>;
  invoiceForBooking(ctx: RequestContext, bookingId: string): Promise<string | null>;
  getCsvMapping(ctx: RequestContext): Promise<CsvColumnMapping | null>;
  setCsvMapping(ctx: RequestContext, mapping: CsvColumnMapping): Promise<CsvColumnMapping>;
}

export function validateCsvMapping(mapping: CsvColumnMapping): CsvColumnMapping {
  if (!mapping.date.trim() || !mapping.amount.trim() || !mapping.reference.trim()) throw new Error('CSV-Spalten für Datum, Betrag und Verwendungszweck sind erforderlich');
  if (mapping.delimiter !== undefined && ![',', ';', '\t'].includes(mapping.delimiter)) throw new Error('Ungültiges CSV-Trennzeichen');
  return { ...mapping, date: mapping.date.trim(), amount: mapping.amount.trim(), reference: mapping.reference.trim() };
}

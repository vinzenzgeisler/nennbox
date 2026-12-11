import { createHash } from 'node:crypto';
import type { BankStatementLine } from './bank-statement-model.js';

const compact = (value: string) =>
  value
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '')
    .slice(0, 200);

const payerKey = (line: BankStatementLine) => {
  const iban = (line.payerIban ?? '').replace(/\s+/g, '').toUpperCase();
  return iban || compact(line.payerName ?? '');
};

/**
 * Stable identity of each statement line, independent of file name and format
 * details: booking day, amount, currency, payer and purpose. The payer (normalized
 * IBAN, else the compact name) belongs to the identity so that two different payers
 * with the same amount and a generic purpose ("Nenngeld") never swap places when a
 * later file lists the day in another order or more completely. Only lines that are
 * interchangeable get a running number, so two equal payments of one payer on the
 * same day stay two lines, while importing the same or an overlapping statement again
 * repeats the same hashes and is recognized as already imported.
 */
export function bankLineHashes(lines: readonly BankStatementLine[]): string[] {
  const seen = new Map<string, number>();
  return lines.map((line) => {
    const base = [
      line.bookingDate,
      String(line.amountCents),
      line.currency,
      payerKey(line),
      compact(line.remittance || line.creditorReference || ''),
    ].join('|');
    const occurrence = seen.get(base) ?? 0;
    seen.set(base, occurrence + 1);
    return createHash('sha256').update(`${base}|${occurrence}`).digest('hex');
  });
}

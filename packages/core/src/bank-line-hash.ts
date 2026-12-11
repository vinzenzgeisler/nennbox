import { createHash } from 'node:crypto';
import type { BankStatementLine } from './bank-statement-model.js';

const compact = (value: string) =>
  value
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '')
    .slice(0, 200);

/**
 * Stable identity of each statement line, independent of file name and format
 * details: booking day, amount, currency and purpose. Identical lines inside one
 * file get a running number, so two equal payments on the same day stay two
 * lines, while importing the same or an overlapping statement again repeats
 * the same hashes and is recognized as already imported.
 */
export function bankLineHashes(lines: readonly BankStatementLine[]): string[] {
  const seen = new Map<string, number>();
  return lines.map((line) => {
    const base = [
      line.bookingDate,
      String(line.amountCents),
      line.currency,
      compact(line.remittance || line.creditorReference || ''),
    ].join('|');
    const occurrence = seen.get(base) ?? 0;
    seen.set(base, occurrence + 1);
    return createHash('sha256').update(`${base}|${occurrence}`).digest('hex');
  });
}

import { BankFileError } from './bank-statement-model.js';

const MAX_CENTS = 2_147_483_647;

/** Exact decimal to integer cents; no floating point. Returns null when not a plain amount. */
export function decimalToCents(
  digits: string,
  decimalSeparator: ',' | '.',
): number | null {
  const sign = digits.startsWith('-') ? -1 : 1;
  const body = digits.replace(/^[-+]/, '');
  const parts = body.split(decimalSeparator);
  if (parts.length > 2) return null;
  const whole = (parts[0] ?? '').replace(/[.,'\s]/g, '');
  const fraction = parts[1] ?? '';
  if (!/^\d{1,10}$/.test(whole) || !/^\d{0,2}$/.test(fraction)) return null;
  const cents = Number(whole) * 100 + Number(fraction.padEnd(2, '0'));
  return cents > MAX_CENTS ? null : sign * cents;
}

/**
 * German and ISO amounts: "1.234,56", "-90,00", "90,00 EUR", "1234.56".
 * With a single separator and exactly three digits after it ("1.234") the
 * separator is taken as a thousands mark, as German exports write them.
 */
export function parseBankAmount(raw: string): number {
  const text = raw
    .replace(/[\s ]/g, '')
    .replace(/(?:EUR|€)$/i, '')
    .replace(/^(?:EUR|€)/i, '');
  const lastComma = text.lastIndexOf(',');
  const lastDot = text.lastIndexOf('.');
  let separator: ',' | '.' = ',';
  if (lastComma >= 0 && lastDot >= 0)
    separator = lastComma > lastDot ? ',' : '.';
  else if (lastDot >= 0) {
    const after = text.length - lastDot - 1;
    separator = after === 3 && text.indexOf('.') === lastDot ? ',' : '.';
  }
  const cents = /^[-+]?[\d.,']+$/.test(text)
    ? decimalToCents(text, separator)
    : null;
  if (cents === null)
    throw new BankFileError('invalid_amount', `Ungültiger Betrag: ${raw}`);
  return cents;
}

/** Real calendar day check; returns the ISO date or null. */
export function isoDate(year: number, month: number, day: number) {
  const date = new Date(Date.UTC(year, month - 1, day));
  const valid =
    year >= 1990 &&
    year <= 2100 &&
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day;
  return valid
    ? `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`
    : null;
}

/** "12.05.2026", "12.05.26", "2026-05-12" (also with a time part). */
export function parseBankDate(raw: string): string {
  const text = raw.trim();
  const german = /^(\d{1,2})[./](\d{1,2})[./](\d{2}|\d{4})$/.exec(text);
  const iso = /^(\d{4})-(\d{2})-(\d{2})(?:[T ].*)?$/.exec(text);
  let result: string | null = null;
  if (german) {
    const year = Number(german[3]);
    result = isoDate(
      year < 100 ? 2000 + year : year,
      Number(german[2]),
      Number(german[1]),
    );
  } else if (iso) {
    result = isoDate(Number(iso[1]), Number(iso[2]), Number(iso[3]));
  }
  if (!result)
    throw new BankFileError('invalid_date', `Ungültiges Datum: ${raw}`);
  return result;
}

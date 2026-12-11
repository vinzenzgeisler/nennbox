import {
  BANK_FILE_LIMITS,
  BankFileError,
  cleanText,
  optionalText,
  type BankStatementLine,
  type ParsedBankStatement,
} from './bank-statement-model.js';
import { parseBankAmount, parseBankDate } from './bank-values.js';
import { detectExtraColumns } from './bank-csv-detect.js';

/** Zero-based column indexes of a bank CSV. */
export interface CsvMapping {
  /** Zero-based row of the header; rows above it (preamble) are ignored. */
  headerRow: number;
  date: number;
  /** Signed amount column. Either this or `credit` is required. */
  amount: number | null;
  /** Separate credit column ("Haben"); debits in "Soll" are ignored. */
  credit: number | null;
  remittance: number[];
  payerName: number | null;
  payerIban: number | null;
  currency: number | null;
  bankReference: number | null;
  /**
   * Debit/credit indicator column ("Soll/Haben", S/H) for unsigned amounts: only credits
   * (H) are imported. `undefined` = not chosen, take it from the header row when the file
   * has one; `null` = the user chose none. Never import unsigned debits as credits.
   */
  indicator?: number | null | undefined;
  /** Booking status column (DKB "Status", Sparkasse "Info"): pending postings are skipped. */
  status?: number | null | undefined;
}

export interface CsvTable {
  delimiter: string;
  rows: string[][];
}

const DELIMITERS = [';', ',', '\t', '|'];

export function decodeBankBytes(bytes: Uint8Array): string {
  try {
    return new TextDecoder('utf-8', { fatal: true, ignoreBOM: false })
      .decode(bytes)
      .replace(/^\u{feff}/u, '');
  } catch {
    try {
      return new TextDecoder('windows-1252', { fatal: true }).decode(bytes);
    } catch {
      throw new BankFileError(
        'invalid_encoding',
        'Die Datei hat keine lesbare Zeichenkodierung (UTF-8 oder Windows-1252).',
      );
    }
  }
}

function splitRows(text: string, delimiter: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  const endCell = () => {
    row.push(cell.length > 2000 ? cell.slice(0, 2000) : cell);
    cell = '';
  };
  for (let i = 0; i < text.length; i++) {
    const char = text[i]!;
    if (quoted) {
      if (char === '"' && text[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (char === '"') quoted = false;
      else cell += char;
    } else if (char === '"' && cell === '') quoted = true;
    else if (char === delimiter) endCell();
    else if (char === '\n' || char === '\r') {
      if (char === '\r' && text[i + 1] === '\n') i++;
      endCell();
      if (row.some((value) => value.trim())) rows.push(row);
      row = [];
      if (rows.length > BANK_FILE_LIMITS.maxLines + 60)
        throw new BankFileError(
          'too_many_lines',
          `Die Datei hat mehr als ${BANK_FILE_LIMITS.maxLines} Zeilen.`,
        );
    } else cell += char;
  }
  if (quoted)
    throw new BankFileError(
      'invalid_csv',
      'Die CSV-Datei hat nicht geschlossene Anführungszeichen.',
    );
  endCell();
  if (row.some((value) => value.trim())) rows.push(row);
  return rows;
}

/** The delimiter that yields the most (and most consistent) columns in the first lines. */
export function readCsvTable(text: string): CsvTable {
  const head = text.split(/\r?\n/).slice(0, 40);
  let best = ';';
  let bestScore = -1;
  for (const delimiter of DELIMITERS) {
    const counts = head
      .map((line) => line.split(delimiter).length - 1)
      .filter((count) => count > 0);
    const score = counts.length
      ? Math.max(...counts) * counts.filter((c) => c >= 2).length
      : 0;
    if (score > bestScore) {
      best = delimiter;
      bestScore = score;
    }
  }
  if (bestScore <= 0)
    throw new BankFileError('invalid_csv', 'Die CSV-Datei hat keine Spalten.');
  return { delimiter: best, rows: splitRows(text, best) };
}

const cell = (row: string[], index: number | null | undefined) =>
  index == null ? '' : (row[index] ?? '').trim();

const CREDIT_MARK = /^(h|haben|c|crdt|credit|gutschrift|eingang)$/i;
const PENDING = /vorgemerkt|vormerk|pending|nicht gebucht|reserviert/i;

export function parseBankCsv(
  table: CsvTable,
  mapping: CsvMapping,
): ParsedBankStatement {
  const lines: BankStatementLine[] = [];
  let skipped = 0;
  const extra = detectExtraColumns(table.rows[mapping.headerRow] ?? []);
  const indicator =
    mapping.indicator === undefined ? extra.indicator : mapping.indicator;
  const status = mapping.status === undefined ? extra.status : mapping.status;
  for (const row of table.rows.slice(mapping.headerRow + 1)) {
    const dateText = cell(row, mapping.date);
    const amountText = cell(row, mapping.amount) || cell(row, mapping.credit);
    // Footers ("Kontostand", totals) have no booking day.
    if (!dateText || !/\d/.test(dateText)) {
      skipped++;
      continue;
    }
    if (!amountText) {
      skipped++;
      continue;
    }
    const cents = parseBankAmount(amountText);
    // Pending postings may change their booking day later and would arrive twice.
    const pending = PENDING.test(cell(row, status));
    // Only an explicit credit mark counts: "S" (Soll) is a debit, unknown marks are not trusted.
    const debit =
      mapping.credit === null &&
      indicator != null &&
      !CREDIT_MARK.test(cell(row, indicator));
    if (cents <= 0 || pending || debit) {
      skipped++;
      continue;
    }
    if (lines.length >= BANK_FILE_LIMITS.maxLines)
      throw new BankFileError(
        'too_many_lines',
        `Die Datei hat mehr als ${BANK_FILE_LIMITS.maxLines} Gutschriften.`,
      );
    const currency = cell(row, mapping.currency).toUpperCase();
    lines.push({
      bookingDate: parseBankDate(dateText),
      amountCents: cents,
      currency: /^[A-Z]{3}$/.test(currency) ? currency : 'EUR',
      payerName: optionalText(cell(row, mapping.payerName), 200),
      payerIban: optionalText(
        cell(row, mapping.payerIban).replace(/\s/g, ''),
        40,
      ),
      remittance: cleanText(
        mapping.remittance.map((index) => cell(row, index)).join(' '),
        1000,
      ),
      creditorReference: null,
      bankReference: optionalText(cell(row, mapping.bankReference), 80),
    });
  }
  if (!lines.length)
    throw new BankFileError(
      'no_credits',
      'Die Datei enthält keine Gutschriften mit gültigem Datum und Betrag.',
    );
  return { format: 'csv', lines, skipped };
}

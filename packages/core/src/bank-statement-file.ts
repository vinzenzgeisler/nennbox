import {
  BankFileError,
  BANK_FILE_LIMITS,
  type ParsedBankStatement,
} from './bank-statement-model.js';
import { parseCamt053 } from './bank-camt.js';
import {
  decodeBankBytes,
  parseBankCsv,
  readCsvTable,
  type CsvMapping,
  type CsvTable,
} from './bank-csv.js';
import { detectCsvMapping } from './bank-csv-detect.js';

export interface CsvPreview {
  headers: string[];
  headerRow: number;
  mapping: CsvMapping | null;
  /** The first rows below the header, as the bank wrote them. */
  sample: string[][];
}

export type BankFileRead =
  | { kind: 'camt053'; statement: ParsedBankStatement }
  | { kind: 'csv'; statement: ParsedBankStatement | null; preview: CsvPreview };

function previewOf(table: CsvTable, mapping: CsvMapping | null): CsvPreview {
  const headerRow = mapping?.headerRow ?? 0;
  const width = Math.min(
    24,
    Math.max(
      ...table.rows.slice(headerRow, headerRow + 6).map((row) => row.length),
      1,
    ),
  );
  const clip = (row: string[]) =>
    Array.from({ length: width }, (_, i) => (row[i] ?? '').trim().slice(0, 80));
  return {
    headers: clip(table.rows[headerRow] ?? []),
    headerRow,
    mapping,
    sample: table.rows.slice(headerRow + 1, headerRow + 6).map(clip),
  };
}

/**
 * Reads an uploaded statement. XML (CAMT.053) is parsed directly; CSV uses the given
 * column mapping, else the detected one. Without a usable mapping `statement` is null
 * and the caller shows the preview for the user to choose the columns.
 */
export function readBankFile(
  bytes: Uint8Array,
  mapping?: CsvMapping,
): BankFileRead {
  if (bytes.byteLength > BANK_FILE_LIMITS.maxBytes)
    throw new BankFileError('too_large', 'Die Datei ist größer als 2 MB.');
  if (!bytes.byteLength)
    throw new BankFileError('empty', 'Die Datei ist leer.');
  const text = decodeBankBytes(bytes);
  if (/^\s*<\?xml|^\s*<(?:[\w.-]+:)?Document[\s>]/i.test(text))
    return { kind: 'camt053', statement: parseCamt053(text) };
  const table = readCsvTable(text);
  const chosen = mapping ?? detectCsvMapping(table);
  const preview = previewOf(table, chosen);
  return {
    kind: 'csv',
    statement: chosen ? parseBankCsv(table, chosen) : null,
    preview,
  };
}

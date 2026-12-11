import type { CsvMapping, CsvTable } from './bank-csv.js';

const fold = (value: string) =>
  value
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/ß/g, 'ss')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

type Column =
  Exclude<keyof CsvMapping, 'headerRow' | 'remittance'> | 'remittance';

/** Header names of the usual German exports (Sparkasse, Volksbank, DKB, Commerzbank, Deutsche Bank), most specific first. */
const SYNONYMS: Record<Column, string[]> = {
  date: [
    'buchungstag',
    'buchungsdatum',
    'buchung',
    'datum',
    'valuta',
    'wertstellung',
  ],
  amount: [
    'betrag',
    'betrag eur',
    'umsatz',
    'betrag in eur',
    'betrag in',
    'amount',
  ],
  credit: ['haben', 'gutschrift', 'haben eur'],
  remittance: [
    'verwendungszweck',
    'zahlungsreferenz',
    'buchungstext',
    'beschreibung',
    'text',
  ],
  payerName: [
    'name zahlungsbeteiligter',
    'zahlungspflichtige r',
    'beguenstigter zahlungspflichtiger',
    'auftraggeber zahlungsempfaenger',
    'auftraggeber',
    'zahlungspflichtiger',
    'name',
    'beguenstigter',
  ],
  payerIban: [
    'iban zahlungsbeteiligter',
    'kontonummer iban',
    'iban auftraggeber',
    'iban zahlungspflichtiger',
    'iban',
  ],
  currency: ['waehrung', 'betrag waehrung', 'wahrung'],
  bankReference: [
    'kundenreferenz end to end',
    'end to end referenz',
    'kundenreferenz',
  ],
};

const PREFIXABLE = new Set([
  'betrag',
  'buchungstag',
  'verwendungszweck',
  'buchungsdatum',
]);

function find(headers: string[], names: string[], taken: Set<number>) {
  for (const name of names) {
    const index = headers.findIndex(
      (header, i) => !taken.has(i) && header === name,
    );
    if (index >= 0) return index;
  }
  // Generic one-word names ("iban", "name") must match exactly: "IBAN Kontoinhaber" is our own account.
  for (const name of names.filter(
    (n) => n.includes(' ') || PREFIXABLE.has(n),
  )) {
    const index = headers.findIndex(
      (header, i) => !taken.has(i) && header.startsWith(`${name} `),
    );
    if (index >= 0) return index;
  }
  return -1;
}

/** Maps the header row `headerRow` of a table to our columns; null when date or amount cannot be found. */
export function mapHeaders(
  headerCells: string[],
  headerRow: number,
): CsvMapping | null {
  const headers = headerCells.map(fold);
  const taken = new Set<number>();
  const pick = (column: Column): number | null => {
    const index = find(headers, SYNONYMS[column], taken);
    if (index < 0) return null;
    taken.add(index);
    return index;
  };
  const date = pick('date');
  const amount = pick('amount');
  const credit = amount === null ? pick('credit') : null;
  if (date === null || (amount === null && credit === null)) return null;
  const mapping: CsvMapping = {
    headerRow,
    date,
    amount,
    credit,
    remittance: [],
    payerName: pick('payerName'),
    payerIban: pick('payerIban'),
    currency: pick('currency'),
    bankReference: pick('bankReference'),
  };
  const purpose = find(headers, ['verwendungszweck'], taken);
  const fallback =
    purpose >= 0 ? purpose : find(headers, SYNONYMS.remittance, taken);
  if (fallback >= 0) mapping.remittance = [fallback];
  return mapping;
}

/** Finds the header row (banks write a preamble above it) and maps its columns. */
export function detectCsvMapping(table: CsvTable): CsvMapping | null {
  for (let row = 0; row < Math.min(table.rows.length, 40); row++) {
    const mapping = mapHeaders(table.rows[row]!, row);
    if (mapping) return mapping;
  }
  return null;
}

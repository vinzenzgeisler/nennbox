export type MatchConfidence = 'certain' | 'suggested' | 'unclear';

export interface BankTransaction {
  bookingDate: string;
  amountCents: number;
  currency: string;
  reference: string;
  creditorReference: string | null;
  payerName: string | null;
  account: string | null;
}

export interface CsvColumnMapping {
  date: string;
  amount: string;
  reference: string;
  payerName?: string;
  account?: string;
  currency?: string;
  delimiter?: ',' | ';' | '\t';
  dateFormat?: 'auto' | 'dd.MM.yyyy' | 'yyyy-MM-dd' | 'dd/MM/yyyy';
  decimalSeparator?: ',' | '.';
}

export interface PaymentCandidate {
  entryId: string;
  registrationGroupId: string;
  orgaCode: string;
  name: string;
  expectedCents: number;
  currency: string;
  bookingDateFrom: string;
  bookingDateTo: string;
  paymentReference?: string | null;
  alreadyPaidCents?: number;
}

export interface PaymentMatch {
  transaction: BankTransaction;
  entryId: string | null;
  registrationGroupId: string | null;
  confidence: MatchConfidence;
  reason: string;
  paymentKind: 'exact' | 'partial' | 'overpayment' | 'duplicate' | null;
}

const text = (value: string): string => value.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").trim();
const tag = (xml: string, name: string): string | null => {
  const match = new RegExp(`<(?:[\\w.-]+:)?${name}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/(?:[\\w.-]+:)?${name}\\s*>`, 'i').exec(xml);
  return match ? text(match[1]!.replace(/<[^>]+>/g, '')) : null;
};

function dateIso(value: string, format: CsvColumnMapping['dateFormat'] = 'auto'): string {
  const raw = value.trim();
  let year: string, month: string, day: string;
  if ((format === 'dd.MM.yyyy' || format === 'dd/MM/yyyy' || format === 'auto') && /^(\d{1,2})[./](\d{1,2})[./](\d{4})$/.test(raw)) {
    const p = /^(\d{1,2})[./](\d{1,2})[./](\d{4})$/.exec(raw)!;
    day = p[1]!.padStart(2, '0'); month = p[2]!.padStart(2, '0'); year = p[3]!;
  } else if (/^\d{4}-\d{2}-\d{2}/.test(raw)) [year, month, day] = raw.slice(0, 10).split('-') as [string, string, string];
  else throw new Error(`Ungültiges Buchungsdatum: ${raw}`);
  const result = `${year}-${month}-${day}`;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(result) || Number(month) < 1 || Number(month) > 12 || Number(day) < 1 || Number(day) > 31 || Number.isNaN(Date.parse(`${result}T00:00:00Z`))) throw new Error(`Ungültiges Buchungsdatum: ${raw}`);
  return result;
}

function amountCents(value: string, decimal: ',' | '.' = ','): number {
  let normalized = value.trim().replace(/[\s€]/g, '');
  if (decimal === ',') normalized = normalized.replace(/\./g, '').replace(',', '.');
  else normalized = normalized.replace(/,/g, '');
  const amount = Number(normalized);
  if (!Number.isFinite(amount) || Math.abs(amount) > 100000000 || !/^[-+]?\d+(?:\.\d{1,2})?$/.test(normalized)) throw new Error(`Ungültiger Betrag: ${value}`);
  const cents = Math.round(amount * 100);
  if (!Number.isSafeInteger(cents) || cents === 0) throw new Error(`Ungültiger Betrag: ${value}`);
  return cents;
}

export function parseCamt053(xml: string): BankTransaction[] {
  if (!/<(?:[\w.-]+:)?Document\b/i.test(xml) || !/<(?:[\w.-]+:)?BkToCstmrStmt\b/i.test(xml)) throw new Error('Kein gültiger CAMT.053-Kontoauszug');
  const statements = [...xml.matchAll(/<(?:[\w.-]+:)?Stmt\b[^>]*>([\s\S]*?)<\/(?:[\w.-]+:)?Stmt\s*>/gi)].map((m) => m[1]!);
  const rows: BankTransaction[] = [];
  for (const statement of statements) {
    const account = tag(statement, 'IBAN') ?? tag(statement, 'Acct');
    for (const item of statement.matchAll(/<(?:[\w.-]+:)?Ntry\b[^>]*>([\s\S]*?)<\/(?:[\w.-]+:)?Ntry\s*>/gi)) {
      const entry = item[1]!;
      const date = tag(entry, 'BookgDt')?.slice(0, 10) ?? null;
      const entryAmount = /<(?:[\w.-]+:)?Amt(?:\s+[^>]*Ccy="([A-Z]{3})")?[^>]*>([\d.,-]+)<\//i.exec(tag(entry, 'Amt') ?? '');
      const direct = /<(?:[\w.-]+:)?Amt(?:\s+[^>]*Ccy="([A-Z]{3})")?[^>]*>([\d.,-]+)<\//i.exec(entry);
      const ccy = direct?.[1] ?? 'EUR';
      const rawAmount = direct?.[2] ?? entryAmount?.[2];
      if (!date || !rawAmount) continue;
      const direction = tag(entry, 'CdtDbtInd');
      const signed = amountCents(rawAmount.replace(',', '.'), '.');
      const txItems = [...entry.matchAll(/<(?:[\w.-]+:)?TxDtls\b[^>]*>([\s\S]*?)<\/(?:[\w.-]+:)?TxDtls\s*>/gi)].map((m) => m[1]!);
      for (const tx of txItems.length ? txItems : [entry]) {
        const detailAmount = /<(?:[\w.-]+:)?TxAmt[^>]*>\s*<(?:[\w.-]+:)?Amt(?:\s+[^>]*Ccy="([A-Z]{3})")?[^>]*>([\d.,-]+)</i.exec(tx);
        const txCents = detailAmount ? amountCents(detailAmount[2]!.replace(',', '.'), '.') : signed;
        const ref = tag(tag(tx, 'RmtInf') ?? '', 'Ustrd') ?? tag(tx, 'Ustrd') ?? '';
        rows.push({ bookingDate: dateIso(date), amountCents: direction === 'DBIT' ? -Math.abs(txCents) : Math.abs(txCents), currency: detailAmount?.[1] ?? ccy, reference: ref, creditorReference: tag(tx, 'Ref'), payerName: tag(tag(tx, 'RltdPties') ?? '', 'Nm') ?? tag(tx, 'Nm'), account: account ?? null });
      }
    }
  }
  if (!rows.length) throw new Error('Der CAMT-Auszug enthält keine Buchungen');
  return rows;
}

export function decodeBankCsv(bytes: Uint8Array, encoding: 'utf-8' | 'latin1' = 'utf-8'): string {
  return new TextDecoder(encoding === 'latin1' ? 'iso-8859-1' : 'utf-8', { fatal: true }).decode(bytes);
}

export function parseBankCsv(csv: string, mapping: CsvColumnMapping): BankTransaction[] {
  const delimiter = mapping.delimiter ?? ';';
  const records: string[][] = [];
  let row: string[] = [], cell = '', quoted = false;
  for (let i = 0; i < csv.length; i++) {
    const ch = csv[i]!;
    if (ch === '"' && quoted && csv[i + 1] === '"') { cell += '"'; i++; }
    else if (ch === '"') quoted = !quoted;
    else if (!quoted && ch === delimiter) { row.push(cell); cell = ''; }
    else if (!quoted && (ch === '\n' || ch === '\r')) { if (ch === '\r' && csv[i + 1] === '\n') i++; row.push(cell); if (row.some((v) => v.trim())) records.push(row); row = []; cell = ''; }
    else cell += ch;
  }
  if (quoted) throw new Error('Nicht geschlossene Anführungszeichen in CSV');
  row.push(cell); if (row.some((v) => v.trim())) records.push(row);
  if (records.length < 2) throw new Error('CSV enthält keine Buchungen');
  const headers = records[0]!.map((v) => v.trim());
  const column = (key: string | undefined, required = false): number | undefined => {
    if (!key) { if (required) throw new Error('Spaltenzuordnung fehlt'); return undefined; }
    const index = /^\d+$/.test(key) ? Number(key) : headers.findIndex((h) => h.toLocaleLowerCase('de-DE') === key.toLocaleLowerCase('de-DE'));
    if (index < 0 || index >= headers.length) { if (required) throw new Error(`CSV-Spalte nicht gefunden: ${key}`); return undefined; }
    return index;
  };
  const date = column(mapping.date, true)!, amount = column(mapping.amount, true)!, reference = column(mapping.reference, true)!;
  const payer = column(mapping.payerName), account = column(mapping.account), currency = column(mapping.currency);
  return records.slice(1).map((cells) => ({ bookingDate: dateIso(cells[date] ?? '', mapping.dateFormat), amountCents: amountCents(cells[amount] ?? '', mapping.decimalSeparator), reference: cells[reference]?.trim() ?? '', creditorReference: null, payerName: payer === undefined ? null : cells[payer]?.trim() || null, account: account === undefined ? null : cells[account]?.trim() || null, currency: currency === undefined ? 'EUR' : cells[currency]?.trim() || 'EUR' }));
}

const codeChars = (value: string) => value.toUpperCase().replace(/[OQ]/g, '0').replace(/[IL]/g, '1').replace(/[^0-9A-Z]/g, '');
const names = (value: string) => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('de-DE').replace(/[^a-z0-9]/g, '');

export function matchBankTransactions(transactions: readonly BankTransaction[], candidates: readonly PaymentCandidate[]): PaymentMatch[] {
  return transactions.map((transaction) => {
    if (transaction.amountCents <= 0) return { transaction, entryId: null, registrationGroupId: null, confidence: 'unclear', reason: 'Keine Zahlungseingangsbuchung (Soll-Buchung oder Storno).', paymentKind: null };
    const normalized = codeChars(`${transaction.creditorReference ?? ''} ${transaction.reference}`);
    const exact = candidates.filter((c) => c.paymentReference && codeChars(transaction.creditorReference ?? transaction.reference).includes(codeChars(c.paymentReference)));
    let possible = exact;
    let confidence: MatchConfidence = 'certain';
    let reason = 'Strukturierte Zahlungsreferenz stimmt exakt überein.';
    if (!possible.length) {
      possible = candidates.filter((c) => normalized.includes(codeChars(c.orgaCode)) && codeChars(c.orgaCode).length >= 4);
      confidence = 'suggested'; reason = 'Orga-Code wurde tolerant im Verwendungszweck erkannt.';
    }
    if (!possible.length) {
      possible = candidates.filter((c) => transaction.amountCents > 0 && Math.abs(transaction.amountCents) === c.expectedCents && transaction.payerName && names(transaction.payerName).includes(names(c.name)) && transaction.bookingDate >= c.bookingDateFrom && transaction.bookingDate <= c.bookingDateTo);
      confidence = 'suggested'; reason = 'Name, Betrag und Buchungszeitraum stimmen überein.';
    }
    if (possible.length !== 1) return { transaction, entryId: null, registrationGroupId: null, confidence: 'unclear', reason: possible.length ? 'Mehrere Nennungen passen; manuelle Auswahl erforderlich.' : 'Keine passende Nennung gefunden.', paymentKind: null };
    const candidate = possible[0]!;
    const alreadyPaid = candidate.alreadyPaidCents ?? 0;
    const kind = transaction.amountCents + alreadyPaid === candidate.expectedCents ? 'exact' : alreadyPaid > 0 ? 'partial' : transaction.amountCents > candidate.expectedCents ? 'overpayment' : 'partial';
    if (alreadyPaid >= candidate.expectedCents) return { transaction, entryId: candidate.entryId, registrationGroupId: candidate.registrationGroupId, confidence: 'unclear', reason: 'Die Nennung ist bereits vollständig bezahlt; mögliche Doppelzahlung.', paymentKind: 'duplicate' };
    if (transaction.currency !== candidate.currency) return { transaction, entryId: candidate.entryId, registrationGroupId: candidate.registrationGroupId, confidence: 'unclear', reason: 'Währung der Buchung weicht von der Nennung ab.', paymentKind: kind };
    if (kind !== 'exact') { confidence = 'suggested'; reason += transaction.amountCents + alreadyPaid > candidate.expectedCents ? ' Überzahlung erkannt.' : ' Teilzahlung erkannt.'; }
    return { transaction, entryId: candidate.entryId, registrationGroupId: candidate.registrationGroupId, confidence, reason, paymentKind: kind };
  });
}

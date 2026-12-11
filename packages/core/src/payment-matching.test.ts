import { describe, expect, it } from 'vitest';
import { matchBankTransactions, parseBankCsv, parseCamt053 } from './payment-matching.js';
import { readFileSync } from 'node:fs';
const fixture = readFileSync(new URL('./fixtures/camt053-anonymized.xml', import.meta.url), 'utf8');

const candidate = {
  entryId: 'entry-a', registrationGroupId: 'group-a', orgaCode: '0AB12', name: 'Max Mustermann', expectedCents: 9000, currency: 'EUR', bookingDateFrom: '2026-01-01', bookingDateTo: '2026-12-31', paymentReference: 'RF18539007547034',
};

describe('bank statement parsing', () => {
  it('parses anonymized CAMT.053 with structured creditor reference and transaction details', () => {
    expect(parseCamt053(fixture)).toEqual([expect.objectContaining({ bookingDate: '2026-05-12', amountCents: 9000, currency: 'EUR', creditorReference: 'RF18539007547034', payerName: 'Max Mustermann', account: 'DE00123456780000000000' })]);
  });
  it.each(['Sparkasse', 'Volksbank', 'DKB', 'Commerzbank', 'Deutsche Bank'])('parses %s-style semicolon CSV in German formats', () => {
    const transactions = parseBankCsv('Buchungstag;Betrag;Verwendungszweck;Auftraggeber\n12.05.2026;90,00;Nennung 0AB12;Max Mustermann', { date: 'Buchungstag', amount: 'Betrag', reference: 'Verwendungszweck', payerName: 'Auftraggeber', decimalSeparator: ',' });
    expect(transactions[0]).toMatchObject({ bookingDate: '2026-05-12', amountCents: 9000, reference: 'Nennung 0AB12', payerName: 'Max Mustermann' });
  });
  it('handles quoted separators, escaped quotes, alternate dates, and indexed column mappings', () => {
    expect(parseBankCsv('Datum,Betrag,Text\n2026-05-12,12.50,"Überweisung, ""Nennung"""', { date: '0', amount: '1', reference: '2', delimiter: ',', decimalSeparator: '.' })[0]).toMatchObject({ bookingDate: '2026-05-12', amountCents: 1250, reference: 'Überweisung, "Nennung"' });
  });
  it('rejects malformed CSV and CAMT data', () => {
    expect(() => parseBankCsv('Datum;Betrag\n01.01.2026;2,00', { date: 'Datum', amount: 'Betrag', reference: 'Text' })).toThrow();
    expect(() => parseCamt053('<nope/>')).toThrow();
  });
});

describe('payment matching', () => {
  const tx = { bookingDate: '2026-05-12', amountCents: 9000, currency: 'EUR', reference: 'Nennung 0AB12', creditorReference: 'RF18539007547034', payerName: 'Max Mustermann', account: null };
  it('prioritizes the structured RF reference and explains the match', () => {
    expect(matchBankTransactions([tx], [candidate])[0]).toMatchObject({ entryId: 'entry-a', confidence: 'certain', reason: expect.stringContaining('Strukturierte'), paymentKind: 'exact' });
  });
  it('tolerates confusing characters in Orga-Codes when there is no structured match', () => {
    expect(matchBankTransactions([{ ...tx, creditorReference: null, reference: 'Nennung OAB12' }], [candidate])[0]).toMatchObject({ entryId: 'entry-a', confidence: 'suggested', reason: expect.stringContaining('Orga-Code') });
  });
  it('marks ambiguous, partial, overpaid, duplicate, and currency-mismatched transactions', () => {
    expect(matchBankTransactions([tx], [candidate, { ...candidate, entryId: 'entry-b' }])[0]).toMatchObject({ confidence: 'unclear', entryId: null });
    expect(matchBankTransactions([{ ...tx, amountCents: 4000, creditorReference: null }], [{ ...candidate, paymentReference: null }])[0]).toMatchObject({ paymentKind: 'partial', confidence: 'suggested' });
    expect(matchBankTransactions([{ ...tx, amountCents: 10000 }], [candidate])[0]).toMatchObject({ paymentKind: 'overpayment', confidence: 'suggested' });
    expect(matchBankTransactions([tx], [{ ...candidate, alreadyPaidCents: 9000 }])[0]).toMatchObject({ paymentKind: 'duplicate', confidence: 'unclear' });
    expect(matchBankTransactions([{ ...tx, currency: 'USD' }], [candidate])[0]).toMatchObject({ confidence: 'unclear', reason: expect.stringContaining('Währung') });
  });
});

import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseCamt053 } from './bank-camt.js';
import { matchBankLine } from './bank-matching.js';
import { BankFileError } from './bank-statement-model.js';

const bytes = (name: string) =>
  new Uint8Array(
    readFileSync(new URL(`./fixtures/bank/${name}`, import.meta.url)),
  );
const text = (name: string) => Buffer.from(bytes(name)).toString('utf8');
const codeOf = (action: () => unknown) => {
  try {
    action();
  } catch (error) {
    return error instanceof BankFileError ? error.code : String(error);
  }
  return 'no error';
};

describe('CAMT.053', () => {
  const parsed = parseCamt053(text('camt053-v08.xml'));
  it('imports only booked credits and counts the rest as skipped', () => {
    expect(parsed.lines.map((line) => line.amountCents)).toEqual([
      9000, 6000, 4000,
    ]);
    expect(parsed.skipped).toBe(3);
  });
  it('reads payer, purpose, structured reference and bank reference', () => {
    expect(parsed.lines[0]).toMatchObject({
      bookingDate: '2026-05-12',
      currency: 'EUR',
      payerName: 'Max Mustermann',
      payerIban: 'DE11222233334444555566',
      creditorReference: 'RF180000 0042',
      bankReference: 'REF-0001',
    });
    expect(parsed.lines[0]!.remittance).toContain('Nenngeld Slalom');
  });
  it('keeps the structured creditor reference next to a free-text purpose that lacks it (#314 review)', () => {
    const xml = text('camt053-v08.xml').replace(
      '<Ustrd>RF18 0000 0042</Ustrd>',
      '',
    );
    const line = parseCamt053(xml).lines[0]!;
    expect(line.remittance).toBe('Nenngeld Slalom RF180000 0042');
    // Only the stored purpose reaches matching: the reference alone makes the match certain.
    expect(
      matchBankLine(line, [
        {
          invoiceId: 'i1',
          paymentReference: 'RF18 0000 0042',
          payerName: 'Jemand Anderes',
          currency: 'EUR',
          totalCents: 9000,
          receivedCents: 0,
          cancelled: false,
        },
      ]),
    ).toMatchObject({ confidence: 'certain', invoiceId: 'i1' });
    // A reference the purpose already carries is not repeated.
    expect(parsed.lines[0]!.remittance).toBe('Nenngeld Slalom RF18 0000 0042');
  });
  it('splits batch entries when the detail amounts add up to the entry', () => {
    expect(parsed.lines.slice(1).map((line) => line.payerName)).toEqual([
      'Verein A',
      'Verein B',
    ]);
    expect(parsed.lines[1]!.bookingDate).toBe('2026-05-13');
  });
  it('reads old schema versions with namespace prefixes', () => {
    const old = parseCamt053(text('camt053-v02-prefixed.xml'));
    expect(old.lines).toHaveLength(1);
    expect(old.lines[0]).toMatchObject({
      amountCents: 123450,
      payerName: 'Erika Beispiel',
    });
  });
  it('rejects DOCTYPE, entities and external references outright', () => {
    expect(codeOf(() => parseCamt053(text('hostile-doctype.xml')))).toBe(
      'forbidden_xml',
    );
  });
  it('rejects malformed, foreign and empty documents', () => {
    expect(codeOf(() => parseCamt053('<Document><Ntry>'))).toBe('invalid_xml');
    expect(codeOf(() => parseCamt053('<?xml version="1.0"?><html/>'))).toBe(
      'unsupported',
    );
    expect(
      codeOf(() =>
        parseCamt053(
          '<Document><BkToCstmrStmt><Stmt/></BkToCstmrStmt></Document>',
        ),
      ),
    ).toBe('empty');
    expect(
      codeOf(() =>
        parseCamt053(text('camt053-v08.xml').replace(/CRDT/g, 'DBIT')),
      ),
    ).toBe('no_credits');
  });
  it('refuses absurdly deep or wide documents', () => {
    expect(
      codeOf(() => parseCamt053(`<Document>${'<a>'.repeat(60)}</Document>`)),
    ).toBe('invalid_xml');
    const wide = `<Document><BkToCstmrStmt><Stmt>${'<x/>'.repeat(200_000)}</Stmt></BkToCstmrStmt></Document>`;
    expect(codeOf(() => parseCamt053(wide))).toBe('invalid_xml');
  });
  it('rejects an amount with sub-cent precision', () => {
    const odd = text('camt053-v02-prefixed.xml').replace('1234.5', '1.234');
    expect(codeOf(() => parseCamt053(odd))).toBe('no_credits');
  });
});

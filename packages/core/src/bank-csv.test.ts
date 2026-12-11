import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { readBankFile } from './bank-statement-file.js';
import { BankFileError } from './bank-statement-model.js';

const bytes = (name: string) =>
  new Uint8Array(
    readFileSync(new URL(`./fixtures/bank/${name}`, import.meta.url)),
  );
const codeOf = (action: () => unknown) => {
  try {
    action();
  } catch (error) {
    return error instanceof BankFileError ? error.code : String(error);
  }
  return 'no error';
};

describe('bank CSV exports', () => {
  it.each([
    ['sparkasse.csv', 9000, 'Max Mustermann', 'DE11222233334444555566'],
    ['volksbank.csv', 9000, 'MUSTERMANN, MAX', 'DE11222233334444555566'],
    ['dkb.csv', 109000, 'Max Mustermann', 'DE11222233334444555566'],
    ['commerzbank.csv', 9000, null, null],
    ['deutsche-bank.csv', 9000, null, null],
  ])('detects the columns of %s', (file, cents, name, iban) => {
    const read = readBankFile(bytes(file));
    expect(read.kind).toBe('csv');
    const lines = read.statement!.lines;
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatchObject({
      bookingDate: '2026-05-12',
      amountCents: cents,
      payerName: name,
      payerIban: iban,
      currency: 'EUR',
    });
    expect(lines[0]!.remittance).toContain(
      file === 'volksbank.csv' ? 'Nenngeld' : 'RF18',
    );
  });
  it('counts debits and footers as skipped, never as credits', () => {
    expect(readBankFile(bytes('sparkasse.csv')).statement!.skipped).toBe(1);
    expect(readBankFile(bytes('deutsche-bank.csv')).statement!.skipped).toBe(2);
  });
  it('falls back from UTF-8 to Windows-1252', () => {
    expect(
      readBankFile(bytes('latin1.csv')).statement!.lines[0]!.remittance,
    ).toBe('Grüße aus München RF18 0000 0042');
  });
  it('offers the preview and no lines when the columns cannot be found', () => {
    const read = readBankFile(
      new TextEncoder().encode('a;b;c\n1;2;3\n4;5;6\n'),
    );
    expect(read).toMatchObject({ kind: 'csv', statement: null });
    if (read.kind === 'csv')
      expect(read.preview.sample).toEqual([
        ['1', '2', '3'],
        ['4', '5', '6'],
      ]);
  });
  it('takes a chosen mapping over the detected one', () => {
    const csv = new TextEncoder().encode(
      'Tag;Wert;Text\n12.05.2026;7,50;Hallo\n',
    );
    const read = readBankFile(csv, {
      headerRow: 0,
      date: 0,
      amount: 1,
      credit: null,
      remittance: [2],
      payerName: null,
      payerIban: null,
      currency: null,
      bankReference: null,
    });
    expect(read.statement!.lines[0]).toMatchObject({
      amountCents: 750,
      remittance: 'Hallo',
    });
  });
  it('never imports unsigned debits marked Soll as credits (VR Soll/Haben, #314 review)', () => {
    const read = readBankFile(bytes('volksbank-soll-haben.csv'));
    expect(read.statement!.lines).toHaveLength(1);
    expect(read.statement!.lines[0]).toMatchObject({
      amountCents: 9000,
      remittance: 'Nenngeld Max',
    });
    expect(read.statement!.skipped).toBe(2);
    expect(read.kind === 'csv' && read.preview.mapping?.indicator).toBe(7);
  });
  it('takes the Soll/Haben column from the header even for a chosen mapping that omits it', () => {
    const chosen = {
      headerRow: 0,
      date: 0,
      amount: 6,
      credit: null,
      remittance: [4],
      payerName: null,
      payerIban: null,
      currency: null,
      bankReference: null,
    };
    expect(
      readBankFile(bytes('volksbank-soll-haben.csv'), chosen).statement!.lines,
    ).toHaveLength(1);
    // An explicit "none" is the user's decision and keeps the old reading.
    expect(
      readBankFile(bytes('volksbank-soll-haben.csv'), {
        ...chosen,
        indicator: null,
      }).statement!.lines,
    ).toHaveLength(3);
  });
  it('does not trust an unknown debit/credit mark', () => {
    const csv = new TextEncoder().encode(
      'Datum;Betrag;S/H\n12.05.2026;5,00;X\n12.05.2026;6,00;h\n12.05.2026;7,00;\n',
    );
    const read = readBankFile(csv);
    expect(read.statement!.lines.map((l) => l.amountCents)).toEqual([600]);
    expect(read.statement!.skipped).toBe(2);
  });
  it.each([
    ['dkb-vorgemerkt.csv', 9000],
    ['sparkasse-vorgemerkt.csv', 9000],
  ])('skips pending postings of %s (#314 review)', (file, cents) => {
    const read = readBankFile(bytes(file));
    expect(read.statement!.lines.map((l) => l.amountCents)).toEqual([cents]);
    expect(read.statement!.skipped).toBe(1);
  });
  it('still reads the booked DKB and Sparkasse examples unchanged', () => {
    expect(readBankFile(bytes('dkb.csv')).statement!.lines).toHaveLength(1);
    expect(readBankFile(bytes('sparkasse.csv')).statement!.lines).toHaveLength(
      1,
    );
  });
  it('rejects hostile CSV and oversized files', () => {
    expect(
      codeOf(() => readBankFile(new TextEncoder().encode('a;b\n"open;1\n'))),
    ).toBe('invalid_csv');
    expect(codeOf(() => readBankFile(new Uint8Array(0)))).toBe('empty');
    expect(codeOf(() => readBankFile(new Uint8Array(2_000_001)))).toBe(
      'too_large',
    );
    // Binary noise never yields lines: it is rejected or shown for column mapping.
    const noise = new Uint8Array([0xff, 0xfe, 0x81, 0x00, 0x3b, 0x3b]);
    expect(
      (() => {
        try {
          return readBankFile(noise).statement;
        } catch {
          return null;
        }
      })(),
    ).toBeNull();
    const many = `Buchungstag;Betrag;Verwendungszweck\n${'12.05.2026;1,00;x\n'.repeat(5_100)}`;
    expect(codeOf(() => readBankFile(new TextEncoder().encode(many)))).toBe(
      'too_many_lines',
    );
    expect(
      codeOf(() =>
        readBankFile(
          new TextEncoder().encode(
            'Buchungstag;Betrag;Verwendungszweck\n12.05.2026;abc;x\n',
          ),
        ),
      ),
    ).toBe('invalid_amount');
  });
  it('treats spreadsheet formulas as plain text', () => {
    const read = readBankFile(
      new TextEncoder().encode(
        'Buchungstag;Betrag;Verwendungszweck\n12.05.2026;1,00;=HYPERLINK("http://x")\n',
      ),
    );
    expect(read.statement!.lines[0]!.remittance).toBe('=HYPERLINK("http://x")');
  });
});

import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { bankLineHashes } from './bank-line-hash.js';
import { parseCamt053 } from './bank-camt.js';
import { readBankFile } from './bank-statement-file.js';
import { BankFileError } from './bank-statement-model.js';
import { matchBankLine } from './bank-matching.js';
import { parseBankAmount, parseBankDate } from './bank-values.js';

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

describe('amounts and dates', () => {
  it.each([
    ['90,00', 9000],
    ['1.234,56', 123456],
    ['1,234.56', 123456],
    ['-90,00', -9000],
    ['90,00 EUR', 9000],
    ['€ 12,5', 1250],
    ['1.234', 123400],
    ['12.5', 1250],
    ['0,07', 7],
    ['1234.56', 123456],
  ])('reads %s as %i cents without floating point', (raw, cents) => {
    expect(parseBankAmount(raw)).toBe(cents);
  });
  it.each(['', 'abc', '1,2,3', '12,345', '99999999999,00', '1e5'])(
    'rejects %j',
    (raw) => expect(codeOf(() => parseBankAmount(raw))).toBe('invalid_amount'),
  );
  it('reads German, short and ISO dates and rejects impossible days', () => {
    expect(parseBankDate('12.05.2026')).toBe('2026-05-12');
    expect(parseBankDate('2.5.26')).toBe('2026-05-02');
    expect(parseBankDate('2026-05-12T08:00:00')).toBe('2026-05-12');
    expect(codeOf(() => parseBankDate('31.02.2026'))).toBe('invalid_date');
    expect(codeOf(() => parseBankDate('gestern'))).toBe('invalid_date');
  });
});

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

describe('line identity', () => {
  const lines = readBankFile(bytes('sparkasse.csv')).statement!.lines;
  const line = lines[0]!;
  it('is stable and independent of whitespace and case in the purpose', () => {
    expect(bankLineHashes([line])).toEqual(
      bankLineHashes([
        {
          ...line,
          remittance: line.remittance.toLowerCase().replace(/ /g, '  '),
        },
      ]),
    );
  });
  it('keeps two equal payments of one file apart but repeats them on re-import', () => {
    const first = bankLineHashes([line, line]);
    expect(first[0]).not.toBe(first[1]);
    expect(bankLineHashes([line])[0]).toBe(first[0]);
    expect(bankLineHashes([line, line])).toEqual(first);
  });
  it('tells payers with the same amount and purpose apart, whatever the file order (#314 review)', () => {
    const generic = {
      ...line,
      remittance: 'Nenngeld',
      creditorReference: null,
    };
    const p1 = {
      ...generic,
      payerName: 'Anna Beispiel',
      payerIban: 'DE02 1203 0000 0000 2020 51',
    };
    const p2 = {
      ...generic,
      payerName: 'Bernd Muster',
      payerIban: 'DE89370400440532013000',
    };
    const [first] = bankLineHashes([p1]);
    const second = bankLineHashes([p2, p1]);
    // File 2 lists the day in another order and more completely: only P2 is new.
    expect(second.filter((hash) => hash !== first)).toEqual([
      bankLineHashes([p2])[0],
    ]);
    expect(second[1]).toBe(first);
    expect(second[0]).not.toBe(first);
    // IBAN spelling does not matter, the name is the fallback without IBAN.
    expect(
      bankLineHashes([{ ...p1, payerIban: 'de02120300000000202051' }])[0],
    ).toBe(first);
    expect(bankLineHashes([{ ...p1, payerIban: null }])[0]).not.toBe(first);
    expect(bankLineHashes([{ ...p1, payerIban: null }])[0]).toBe(
      bankLineHashes([
        { ...p1, payerIban: null, payerName: 'ANNA  beispiel' },
      ])[0],
    );
  });
  it('differs for another amount, day or purpose', () => {
    const base = bankLineHashes([line])[0];
    for (const change of [
      { amountCents: 9001 },
      { bookingDate: '2026-05-13' },
      { remittance: 'anderes' },
    ])
      expect(bankLineHashes([{ ...line, ...change }])[0]).not.toBe(base);
  });
});

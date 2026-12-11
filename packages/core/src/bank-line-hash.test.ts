import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { bankLineHashes } from './bank-line-hash.js';
import { readBankFile } from './bank-statement-file.js';

const bytes = (name: string) =>
  new Uint8Array(
    readFileSync(new URL(`./fixtures/bank/${name}`, import.meta.url)),
  );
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

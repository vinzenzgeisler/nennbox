import { describe, expect, it } from 'vitest';
import { matchBankLine, type BankMatchCandidate } from './bank-matching.js';
import type { BankStatementLine } from './bank-statement-model.js';

const invoice = (
  id: string,
  extra: Partial<BankMatchCandidate> = {},
): BankMatchCandidate => ({
  invoiceId: id,
  paymentReference: `RF18${id.padStart(8, '0')}`,
  payerName: 'Max Mustermann',
  currency: 'EUR',
  totalCents: 9000,
  receivedCents: 0,
  cancelled: false,
  ...extra,
});
const line = (extra: Partial<BankStatementLine> = {}): BankStatementLine => ({
  bookingDate: '2026-05-12',
  amountCents: 9000,
  currency: 'EUR',
  payerName: 'Hans Wurst',
  payerIban: null,
  remittance: 'Nenngeld',
  creditorReference: null,
  bankReference: null,
  ...extra,
});
const a = invoice('42');
const b = invoice('43', { payerName: 'Erika Beispiel' });

describe('matching a credit to an invoice', () => {
  it('is certain with reference in the purpose and the exact open amount', () => {
    expect(
      matchBankLine(line({ remittance: 'RF18 0000 0042 Slalom' }), [a, b]),
    ).toEqual({
      confidence: 'certain',
      reason: 'reference_amount',
      invoiceId: '42',
      openCents: 9000,
      bookable: true,
    });
  });
  it('reads the reference from the structured field and tolerates case and separators', () => {
    expect(
      matchBankLine(line({ creditorReference: 'rf18-0000-0042' }), [a, b])
        .confidence,
    ).toBe('certain');
  });
  it('asks for a check on a partial payment and subtracts what was already received', () => {
    expect(
      matchBankLine(line({ remittance: 'RF180000 0042', amountCents: 4000 }), [
        a,
      ]),
    ).toMatchObject({
      confidence: 'check',
      reason: 'reference_partial',
      bookable: true,
    });
    expect(
      matchBankLine(line({ remittance: 'RF180000 0042', amountCents: 5000 }), [
        invoice('42', { receivedCents: 4000 }),
      ]),
    ).toMatchObject({ confidence: 'certain', openCents: 5000 });
  });
  it('flags an overpayment as not bookable', () => {
    expect(
      matchBankLine(line({ remittance: 'RF180000 0042', amountCents: 9500 }), [
        a,
      ]),
    ).toMatchObject({
      confidence: 'check',
      reason: 'reference_overpayment',
      bookable: false,
    });
  });
  it('does not propose a paid, cancelled or foreign-currency invoice', () => {
    const text = { remittance: 'RF180000 0042' };
    expect(
      matchBankLine(line(text), [invoice('42', { receivedCents: 9000 })]),
    ).toMatchObject({
      confidence: 'none',
      reason: 'already_paid',
      bookable: false,
    });
    expect(
      matchBankLine(line(text), [invoice('42', { cancelled: true })]),
    ).toMatchObject({ confidence: 'none', reason: 'cancelled' });
    expect(
      matchBankLine(line({ ...text, currency: 'USD' }), [a]),
    ).toMatchObject({ confidence: 'none', reason: 'currency' });
  });
  it('is ambiguous when two references occur', () => {
    expect(
      matchBankLine(line({ remittance: 'RF180000 0042 und RF180000 0043' }), [
        a,
        b,
      ]),
    ).toMatchObject({
      confidence: 'none',
      reason: 'ambiguous',
      invoiceId: null,
    });
  });
  it('ignores too short references', () => {
    expect(
      matchBankLine(line({ remittance: 'RF1' }), [
        invoice('1', { paymentReference: 'RF1' }),
      ]).confidence,
    ).toBe('none');
  });
  it('suggests by payer name and exact amount, in any name order', () => {
    for (const payerName of [
      'Max Mustermann',
      'MUSTERMANN, MAX',
      'Erika und Max Mustermann',
    ])
      expect(matchBankLine(line({ payerName }), [a, b])).toMatchObject({
        confidence: 'check',
        reason: 'name_amount',
        invoiceId: '42',
      });
  });
  it('does not suggest by name when amount or name differ, or when the name is not unique', () => {
    expect(
      matchBankLine(line({ payerName: 'Max Mustermann', amountCents: 8000 }), [
        a,
      ]).confidence,
    ).toBe('none');
    expect(
      matchBankLine(line({ payerName: 'Max Muster' }), [a]).confidence,
    ).toBe('none');
    expect(
      matchBankLine(line({ payerName: 'Max Mustermann' }), [a, invoice('44')]),
    ).toMatchObject({ confidence: 'none', reason: 'ambiguous' });
    expect(
      matchBankLine(line({ payerName: 'Mustermann' }), [a]).confidence,
    ).toBe('none');
  });
  it('treats umlauts and transliterations alike', () => {
    expect(
      matchBankLine(line({ payerName: 'Jürgen Strauss' }), [
        invoice('9', { payerName: 'Juergen Strauß' }),
      ]).confidence,
    ).toBe('check');
    expect(
      matchBankLine(line({ payerName: 'José Müller' }), [
        invoice('9', { payerName: 'Jose Mueller' }),
      ]).confidence,
    ).toBe('check');
  });
  it('leaves everything else unmatched', () => {
    expect(matchBankLine(line(), [a, b])).toEqual({
      confidence: 'none',
      reason: 'no_match',
      invoiceId: null,
      openCents: null,
      bookable: false,
    });
  });
});

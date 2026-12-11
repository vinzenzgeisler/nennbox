import { describe, expect, it } from 'vitest';
import { BankFileError } from './bank-statement-model.js';
import { parseBankAmount, parseBankDate } from './bank-values.js';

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

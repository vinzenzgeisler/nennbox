import { describe, expect, it } from 'vitest';
import type { SetupDraft } from './eventSetupApi.js';
import { recipientChanged, withLoadedRecipient } from './recipientChange.js';

const blank = {
  accountName: '',
  recipientAddress: '',
  iban: '',
  bic: '',
} as SetupDraft;
const loaded = {
  accountName: 'MSC',
  address: 'Rennweg 1, 12345 Berlin',
  iban: 'DE89370400440532013000',
  bic: null,
};

describe('recipientChanged', () => {
  it('does not write back an account that was only displayed', () => {
    expect(recipientChanged(withLoadedRecipient(blank, loaded))).toBe(false);
  });
  it('writes an edited or newly typed account', () => {
    const shown = withLoadedRecipient(blank, loaded);
    expect(recipientChanged({ ...shown, bic: 'COBADEFFXXX' })).toBe(true);
    expect(recipientChanged({ ...blank, iban: loaded.iban })).toBe(true);
  });
});

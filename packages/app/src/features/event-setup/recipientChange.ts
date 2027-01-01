import type { SetupDraft } from './eventSetupApi.js';

export type RecipientFields = Pick<
  SetupDraft,
  'accountName' | 'recipientAddress' | 'iban' | 'bic'
>;

export const recipientFields = (draft: RecipientFields): RecipientFields => ({
  accountName: draft.accountName,
  recipientAddress: draft.recipientAddress,
  iban: draft.iban,
  bic: draft.bic,
});

/**
 * The bank account is organization-wide. A form that merely displays the loaded account must
 * not PUT it back on save: that would overwrite a newer edit made elsewhere with stale values.
 */
export const recipientChanged = (draft: SetupDraft): boolean => {
  const original = draft.recipientOriginal;
  if (!original) return true;
  return (Object.keys(original) as (keyof RecipientFields)[]).some(
    (key) => original[key] !== draft[key],
  );
};

export const withLoadedRecipient = (
  draft: SetupDraft,
  recipient: {
    accountName: string;
    address?: string | null | undefined;
    iban: string;
    bic: string | null;
  },
): SetupDraft => {
  const fields = {
    accountName: recipient.accountName,
    recipientAddress: recipient.address ?? '',
    iban: recipient.iban,
    bic: recipient.bic ?? '',
  };
  return { ...draft, ...fields, recipientOriginal: fields };
};

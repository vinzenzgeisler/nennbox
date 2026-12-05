/** Longest postal address the server accepts (UpdateOrganizationRequest). */
export const clubAddressMaxLength = 500;

/** Empty is allowed (the link is optional); otherwise an http(s) address. */
export const validClubUrl = (value: string) => {
  if (!value.trim()) return true;
  try {
    return ['https:', 'http:'].includes(new URL(value.trim()).protocol);
  } catch {
    return false;
  }
};

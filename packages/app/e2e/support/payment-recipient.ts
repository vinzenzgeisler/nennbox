type Call = (path: string, method: string, data?: unknown) => Promise<unknown>;

/**
 * Makes sure the organization has a bank account, which an event needs to open with a transfer.
 * The account is organization-wide and shared by every spec in the run, and a PUT without
 * `address` blanks the stored address (event-setup.spec.ts saves one and reads it back), so a
 * spec that only needs *an* account must never overwrite an existing one.
 */
export async function ensurePaymentRecipient(
  call: Call,
  accountName = 'Rallye Club',
): Promise<void> {
  const { recipient } = (await call(
    '/admin/organization/payment-recipient',
    'GET',
  )) as { recipient: unknown };
  if (recipient) return;
  await call('/admin/organization/payment-recipient', 'PUT', {
    accountName,
    iban: 'DE89370400440532013000',
    bic: 'COBADEFFXXX',
  });
}

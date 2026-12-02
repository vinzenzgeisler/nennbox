import { CheckoutStartError } from './EmbeddedCheckout.js';

/** Asks the server for the checkout of an invoice (a public registration's payment) and returns its client secret. */
export async function startInvoiceCheckout(
  organizationId: string,
  invoiceId: string,
): Promise<string> {
  const response = await fetch(
    `/public/organizations/${encodeURIComponent(organizationId)}/invoices/${encodeURIComponent(invoiceId)}/checkout`,
    { method: 'POST', headers: { 'content-type': 'application/json' } },
  );
  const result = (await response.json().catch(() => null)) as {
    clientSecret?: string;
  } | null;
  if (!response.ok || !result?.clientSecret)
    throw new CheckoutStartError(response.status);
  return result.clientSecret;
}

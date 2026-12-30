import {
  CheckoutStartError,
  type CheckoutStartResult,
} from './EmbeddedCheckout.js';

/** Asks the server for the checkout of an invoice (a public registration's payment) and returns its client secret. */
export async function startInvoiceCheckout(
  organizationId: string,
  invoiceId: string,
): Promise<CheckoutStartResult> {
  const response = await fetch(
    `/public/organizations/${encodeURIComponent(organizationId)}/invoices/${encodeURIComponent(invoiceId)}/checkout`,
    { method: 'POST', headers: { 'content-type': 'application/json' } },
  );
  const result = (await response.json().catch(() => null)) as {
    clientSecret?: string;
    dueAt?: string | null;
  } | null;
  if (!response.ok || !result?.clientSecret)
    throw new CheckoutStartError(response.status);
  return { clientSecret: result.clientSecret, dueAt: result.dueAt ?? null };
}

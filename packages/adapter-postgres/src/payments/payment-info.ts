import type { ActiveMethods } from '@nennbox/contracts';

export interface PaymentInfoInput {
  locale: import('@nennbox/contracts').ParticipantLocale;
  methods: ActiveMethods;
  recipient: {
    accountName: string;
    iban: string;
    bic: string | null;
  } | null;
  reference: string;
  /** Absolute link where the payer can pay online; only passed when online payment is on. */
  payLink: string | null;
}

/**
 * The "how to pay" block of reminder and change mails. It names only what the event offers:
 * no bank details without transfer, no pay link without online payment, no hint about the
 * event site unless on-site payment is on.
 */
export function composePaymentInfo(input: PaymentInfoInput): string {
  const de = input.locale === 'de';
  const lines: string[] = [];
  if (input.methods.transfer && input.recipient) {
    const bic = input.recipient.bic ? `, BIC ${input.recipient.bic}` : '';
    lines.push(
      de
        ? `Überweisung an ${input.recipient.accountName}, IBAN ${input.recipient.iban}${bic}, Verwendungszweck: ${input.reference}`
        : `Bank transfer to ${input.recipient.accountName}, IBAN ${input.recipient.iban}${bic}, reference: ${input.reference}`,
    );
  }
  if (input.methods.online && input.payLink)
    lines.push(
      de ? `Online bezahlen: ${input.payLink}` : `Pay online: ${input.payLink}`,
    );
  if (input.methods.onsite)
    lines.push(
      de
        ? 'Zahlung auch vor Ort möglich.'
        : 'Payment on site is also possible.',
    );
  return lines.join('\n');
}

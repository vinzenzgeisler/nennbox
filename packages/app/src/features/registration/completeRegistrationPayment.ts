import type { PublicRegistrationResponse } from '@nennbox/contracts';

type PaymentInstructions = NonNullable<
  PublicRegistrationResponse['paymentInstructions']
>;
// Keep compatibility with a cached response from an older server.
export type RegistrationSubmissionResult = Partial<PublicRegistrationResponse>;

/**
 * What follows a received entry. Bank-transfer details are shown right away.
 * Online payment opens the embedded checkout on the confirmation page, which
 * asks the server for it and can retry on its own, so nothing is started here.
 */
export function completeRegistrationPayment({
  result,
  paymentChoice,
  setPaymentInstructions,
  setSubmitted,
}: {
  result: RegistrationSubmissionResult;
  paymentChoice: 'online' | 'bank_transfer' | 'later';
  setPaymentInstructions: (value: PaymentInstructions) => void;
  setSubmitted: (value: boolean) => void;
}) {
  setSubmitted(true);
  if (paymentChoice === 'bank_transfer' && result.paymentInstructions)
    setPaymentInstructions(result.paymentInstructions);
}

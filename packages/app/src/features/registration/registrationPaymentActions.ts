import type { RegistrationModel } from './RegistrationModel.js';
import {
  completeRegistrationPayment,
  type RegistrationSubmissionResult,
} from './completeRegistrationPayment.js';

export function createPaymentActions(model: RegistrationModel) {
  function startPayment(result: RegistrationSubmissionResult) {
    completeRegistrationPayment({
      result,
      paymentChoice: model.paymentChoice,
      setPaymentInstructions: model.setPaymentInstructions,
      setSubmitted: model.setSubmitted,
    });
  }
  return { startPayment };
}

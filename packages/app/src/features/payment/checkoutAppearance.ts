import interRegular from '@fontsource/inter/files/inter-latin-400-normal.woff2?url';
import interMedium from '@fontsource/inter/files/inter-latin-500-normal.woff2?url';
import { registrationPaymentTokens } from '@nennbox/ui';
import type { StripeCheckoutElementsOptions } from '@stripe/stripe-js';

/** Stripe frames cannot resolve the host's CSS custom properties. */
export function checkoutAppearance(
  element: HTMLElement,
): StripeCheckoutElementsOptions {
  const style = getComputedStyle(element);
  return {
    savedPaymentMethod: { enableSave: 'never', enableRedisplay: 'never' },
    appearance: {
      theme: 'stripe',
      variables: {
        colorPrimary:
          style.getPropertyValue('--ak').trim() ||
          style.getPropertyValue('--brand-primary').trim() ||
          registrationPaymentTokens.primary,
        colorBackground: registrationPaymentTokens.background,
        colorText: registrationPaymentTokens.text,
        colorDanger: registrationPaymentTokens.danger,
        fontFamily: style.fontFamily || registrationPaymentTokens.fontFamily,
        fontSizeBase: '16px',
        borderRadius: registrationPaymentTokens.fieldRadius,
        spacingUnit: registrationPaymentTokens.spacingUnit,
      },
    },
    // Same local font as the public form, explicitly loaded inside Stripe's frame.
    fonts: [
      {
        family: 'Inter',
        src: new URL(interRegular, window.location.origin).href,
        weight: '400',
        style: 'normal',
      },
      {
        family: 'Inter',
        src: new URL(interMedium, window.location.origin).href,
        weight: '500',
        style: 'normal',
      },
    ],
  };
}

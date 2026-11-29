import { useEffect, useState } from 'react';
import { adminFetch } from '../../auth.js';

/** What the server can do about online payment; `null` while unknown. */
export interface PaymentProviderStatus {
  readonly configured: boolean;
  readonly mode: 'test' | 'live' | null;
}

/**
 * Asks the server whether it has a payment provider. Settings use it to say
 * "switched on, but this server cannot take payments" instead of letting the
 * option vanish for participants without any hint.
 */
export function usePaymentProvider(): PaymentProviderStatus | null {
  const [status, setStatus] = useState<PaymentProviderStatus | null>(null);
  useEffect(() => {
    let alive = true;
    void (async () => {
      try {
        const response = await adminFetch('/admin/payments/provider', {
          credentials: 'same-origin',
          cache: 'no-store',
        });
        const value = response.ok
          ? ((await response.json()) as PaymentProviderStatus)
          : null;
        if (alive) setStatus(value);
      } catch {
        // Without an answer the settings simply show no server hint.
        if (alive) setStatus(null);
      }
    })();
    return () => {
      alive = false;
    };
  }, []);
  return status;
}

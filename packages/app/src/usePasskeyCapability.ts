import { useEffect, useState } from 'react';

/** Canonical server capability, not merely browser API availability. Fail closed. */
export function usePasskeyCapability() {
  const [enabled, setEnabled] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    void fetch('/auth/passkeys/capabilities', {
      cache: 'no-store',
      signal: controller.signal,
    })
      .then(async (response) => {
        if (response.ok && !controller.signal.aborted) {
          const data = (await response.json()) as { enabled?: boolean };
          if (!controller.signal.aborted) setEnabled(data.enabled === true);
        }
      })
      .catch(() => undefined);
    return () => controller.abort();
  }, []);
  return enabled;
}

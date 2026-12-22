import { useEffect, useState } from 'react';
import { adminFetch } from '../../auth.js';

/** Fail closed: no support menu entry unless the installation explicitly enables it. */
export function useSupportAvailable() {
  const [enabled, setEnabled] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    void adminFetch('/admin/support/config', {
      signal: controller.signal,
      cache: 'no-store',
    })
      .then(async (response) =>
        response.ok ? (response.json() as Promise<{ enabled: boolean }>) : null,
      )
      .then((config) => {
        if (!controller.signal.aborted) setEnabled(config?.enabled === true);
      })
      .catch(() => undefined);
    return () => controller.abort();
  }, []);
  return enabled;
}

import { useContext, useEffect, useState } from 'react';
import { adminFetch } from '../../auth.js';
import { RuntimeHelp } from './RuntimeCapabilities.js';

/** Fail closed: no support menu entry unless the installation explicitly enables it. */
export function useSupportAvailable() {
  const [enabled, setEnabled] = useState(false);
  const { deploymentMode } = useContext(RuntimeHelp);
  useEffect(() => {
    if (deploymentMode !== 'cloud') return;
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
  }, [deploymentMode]);
  return deploymentMode === 'cloud' && enabled;
}

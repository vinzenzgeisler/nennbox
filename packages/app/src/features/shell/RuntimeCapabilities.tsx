import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react';
import { RuntimeBootstrapResponse } from '@nennbox/contracts';

export const RuntimeCapabilities = createContext<readonly string[]>([]);

export function useRuntimeCapability(capability: string) {
  return useContext(RuntimeCapabilities).includes(capability);
}

/** Load once for the admin workspace, and fail closed until bootstrap is known. */
export function RuntimeCapabilitiesProvider({
  children,
}: {
  children: ReactNode;
}) {
  const [capabilities, setCapabilities] = useState<readonly string[]>([]);
  useEffect(() => {
    const controller = new AbortController();
    void fetch('/runtime/bootstrap', {
      credentials: 'same-origin',
      cache: 'no-cache',
      signal: controller.signal,
    })
      .then(async (response) => {
        if (!response.ok) throw new Error('Runtime unavailable');
        return RuntimeBootstrapResponse.parse(await response.json());
      })
      .then((config) => {
        if (!controller.signal.aborted) setCapabilities(config.capabilities);
      })
      .catch(() => undefined);
    return () => controller.abort();
  }, []);
  return (
    <RuntimeCapabilities.Provider value={capabilities}>
      {children}
    </RuntimeCapabilities.Provider>
  );
}

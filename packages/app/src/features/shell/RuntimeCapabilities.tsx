import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react';
import { HelpLinksSchema, RuntimeBootstrapResponse } from '@nennbox/contracts';

export const RuntimeCapabilities = createContext<readonly string[]>([]);
export const RuntimeHelp = createContext<
  Pick<RuntimeBootstrapResponse, 'deploymentMode' | 'helpLinks'>
>({
  deploymentMode: 'community',
  helpLinks: HelpLinksSchema.parse({}),
});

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
  const [help, setHelp] = useState(useContext(RuntimeHelp));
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
        if (!controller.signal.aborted) {
          setCapabilities(config.capabilities);
          setHelp({
            deploymentMode: config.deploymentMode,
            helpLinks: config.helpLinks,
          });
        }
      })
      .catch(() => undefined);
    return () => controller.abort();
  }, []);
  return (
    <RuntimeCapabilities.Provider value={capabilities}>
      <RuntimeHelp.Provider value={help}>{children}</RuntimeHelp.Provider>
    </RuntimeCapabilities.Provider>
  );
}

// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, expect, it, vi } from 'vitest';
import { usePasskeyCapability } from './usePasskeyCapability.js';
function Probe() {
  return <span>{String(usePasskeyCapability())}</span>;
}
afterEach(() => vi.unstubAllGlobals());
it.each([true, false, 'unavailable'])(
  'fails closed until the canonical capability resolves (%s)',
  async (enabled) => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    let finish!: (value: Response) => void;
    const request = vi.fn(
      () =>
        new Promise<Response>((resolve) => {
          finish = resolve;
        }),
    );
    vi.stubGlobal('fetch', request);
    const host = document.createElement('div');
    const root = createRoot(host);
    try {
      await act(async () => root.render(<Probe />));
      expect(host.textContent).toBe('false');
      await act(async () =>
        finish(
          new Response(JSON.stringify({ enabled }), {
            status: enabled === 'unavailable' ? 503 : 200,
          }),
        ),
      );
      expect(host.textContent).toBe(String(enabled === true));
      expect(request).toHaveBeenCalledWith(
        '/auth/passkeys/capabilities',
        expect.objectContaining({ cache: 'no-store' }),
      );
    } finally {
      await act(async () => root.unmount());
    }
  },
);

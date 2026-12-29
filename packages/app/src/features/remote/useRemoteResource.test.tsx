// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import { useRemoteResource } from './useRemoteResource.js';
import { ApiRequestError } from './apiRequest.js';

it('retains the same resource on network errors but drops it on permission errors and resource switches', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  const host = document.createElement('div');
  const root = createRoot(host);
  let resource!: ReturnType<typeof useRemoteResource<string>>;
  const load = vi.fn(async () => 'Bestand');
  function Harness({
    read,
  }: {
    read: (signal: AbortSignal) => Promise<string>;
  }) {
    resource = useRemoteResource(read);
    return null;
  }
  try {
    await act(async () => root.render(<Harness read={load} />));
    expect(resource.state).toEqual({ status: 'ready', data: 'Bestand' });
    load.mockRejectedValueOnce(new Error('offline'));
    await act(async () => resource.reload());
    expect(resource.state).toEqual({
      status: 'error',
      kind: 'unavailable',
      data: 'Bestand',
    });
    load.mockRejectedValueOnce(new ApiRequestError('forbidden'));
    await act(async () => resource.reload());
    expect(resource.state).toEqual({ status: 'error', kind: 'forbidden' });
    const other = vi.fn(() => new Promise<string>(() => {}));
    await act(async () => root.render(<Harness read={other} />));
    expect(resource.state).toEqual({ status: 'loading' });
  } finally {
    await act(async () => root.unmount());
    vi.unstubAllGlobals();
  }
});

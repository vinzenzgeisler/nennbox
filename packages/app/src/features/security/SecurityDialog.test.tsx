// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import { SecurityDialog } from './SecurityDialog.js';

const mounted = vi.hoisted(() => vi.fn());
vi.mock('./SecuritySettings.js', () => ({
  SecuritySettings: () => {
    mounted();
    return null;
  },
}));

it('does not fetch account security data until the dialog is opened', () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);
  try {
    act(() =>
      root.render(
        <SecurityDialog open={false} locale="de" onClose={() => undefined} />,
      ),
    );
    expect(mounted).not.toHaveBeenCalled();
    act(() =>
      root.render(
        <SecurityDialog open locale="de" onClose={() => undefined} />,
      ),
    );
    expect(mounted).toHaveBeenCalledTimes(1);
  } finally {
    act(() => root.unmount());
    host.remove();
    vi.unstubAllGlobals();
  }
});

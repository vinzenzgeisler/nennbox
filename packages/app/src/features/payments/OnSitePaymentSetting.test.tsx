// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import { OnSitePaymentSetting } from './OnSitePaymentSetting.js';

it('offers one existing onsite option, not unsupported cash/card settings', () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  const host = document.createElement('div');
  const root = createRoot(host);
  const onChange = vi.fn();
  try {
    act(() =>
      root.render(<OnSitePaymentSetting enabled={false} onChange={onChange} />),
    );
    expect(host.textContent).toContain('Kasse vor Ort');
    expect(host.querySelectorAll('input')).toHaveLength(1);
    act(() => host.querySelector('input')!.click());
    expect(onChange).toHaveBeenCalledWith(true);
    act(() =>
      root.render(<OnSitePaymentSetting enabled onChange={onChange} />),
    );
    expect(host.querySelector('input')!.checked).toBe(true);
  } finally {
    act(() => root.unmount());
    vi.unstubAllGlobals();
  }
});

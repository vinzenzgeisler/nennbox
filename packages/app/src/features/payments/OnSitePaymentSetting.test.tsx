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
    expect(host.textContent).toContain('Aus');
    expect(host.textContent).toContain(
      'Bargeld oder Karte am eigenen Terminal',
    );
    expect(host.textContent).toContain('gemeinsam, unabhängig von Stripe');
    expect(host.textContent).not.toContain('bis zur Buchung');
    act(() => host.querySelector('input')!.click());
    expect(onChange).toHaveBeenCalledWith(true);
    act(() =>
      root.render(<OnSitePaymentSetting enabled onChange={onChange} />),
    );
    expect(host.querySelector('input')!.checked).toBe(true);
    expect(host.textContent).toContain('Aktiv');
    expect(host.textContent).toContain('bis zur Buchung der Zahlung offen');
    expect(host.textContent).toContain('Zahlungen → Kasse');
    act(() =>
      root.render(
        <OnSitePaymentSetting enabled disabled onChange={onChange} />,
      ),
    );
    expect(host.querySelector('input')!.disabled).toBe(true);
    act(() => host.querySelector('input')!.click());
    expect(onChange).toHaveBeenCalledTimes(1);
  } finally {
    act(() => root.unmount());
    vi.unstubAllGlobals();
  }
});

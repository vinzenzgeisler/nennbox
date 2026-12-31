import { describe, expect, it } from 'vitest';
import {
  canRegisterServiceWorker,
  createTakeoverGate,
} from './serviceWorker.js';
import { installHintMode, isAdminAppPath, isIosSafari } from './installHint.js';

describe('service worker registration', () => {
  const ok = { production: true, secureContext: true, supported: true };
  it('registers in production builds over HTTPS or localhost', () => {
    expect(canRegisterServiceWorker(ok)).toBe(true);
  });
  it('stays off in development, on insecure origins and without support', () => {
    expect(canRegisterServiceWorker({ ...ok, production: false })).toBe(false);
    expect(canRegisterServiceWorker({ ...ok, secureContext: false })).toBe(
      false,
    );
    expect(canRegisterServiceWorker({ ...ok, supported: false })).toBe(false);
  });
});

describe('service worker takeover', () => {
  it('does not reload when the first install claims the page (#464)', () => {
    const shouldReload = createTakeoverGate(false);
    expect(shouldReload()).toBe(false);
    // A later update takes over from the now existing controller.
    expect(shouldReload()).toBe(true);
  });
  it('reloads when an update replaces an existing controller', () => {
    expect(createTakeoverGate(true)()).toBe(true);
  });
});

describe('install hint', () => {
  const base = {
    phone: true,
    standalone: false,
    dismissed: false,
    pathname: '/app',
    promptAvailable: false,
    iosSafari: false,
  };
  it('offers the native prompt or the iOS instruction, nothing else', () => {
    expect(installHintMode({ ...base, promptAvailable: true })).toBe('prompt');
    expect(installHintMode({ ...base, iosSafari: true })).toBe('ios');
    expect(installHintMode(base)).toBeNull();
  });
  it('stays quiet on desktop, in the installed app, after dismissal and outside the admin app', () => {
    const on = { ...base, promptAvailable: true };
    expect(installHintMode({ ...on, phone: false })).toBeNull();
    expect(installHintMode({ ...on, standalone: true })).toBeNull();
    expect(installHintMode({ ...on, dismissed: true })).toBeNull();
    expect(installHintMode({ ...on, pathname: '/register/abc' })).toBeNull();
    expect(isAdminAppPath('/app/entries')).toBe(true);
    expect(isAdminAppPath('/apparatus')).toBe(false);
  });
  it('recognises Safari on iPhone but not Chrome on iOS', () => {
    const safari =
      'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';
    expect(isIosSafari(safari)).toBe(true);
    expect(isIosSafari(safari.replace('Version/18.0', 'CriOS/130.0'))).toBe(
      false,
    );
  });
});

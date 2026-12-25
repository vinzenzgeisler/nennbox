/** Decides when the dismissible "install the app" hint appears (#381). */

export type InstallPlatform = 'prompt' | 'ios' | null;

const STORAGE_KEY = 'nennbox.pwa.install-hint-dismissed';
const SNOOZE_MS = 90 * 24 * 60 * 60 * 1000;

export function isStandalone(): boolean {
  return (
    window.matchMedia?.('(display-mode: standalone)').matches === true ||
    (navigator as { standalone?: boolean }).standalone === true
  );
}

export function isIosSafari(userAgent = navigator.userAgent): boolean {
  const ios =
    /iPhone|iPad|iPod/.test(userAgent) ||
    // iPadOS reports itself as a Mac with touch.
    (/Macintosh/.test(userAgent) && navigator.maxTouchPoints > 1);
  return (
    ios && /Safari/.test(userAgent) && !/CriOS|FxiOS|EdgiOS/.test(userAgent)
  );
}

export function installHintDismissed(now = Date.now()): boolean {
  try {
    const value = Number(window.localStorage.getItem(STORAGE_KEY));
    return Number.isFinite(value) && value > 0 && now - value < SNOOZE_MS;
  } catch {
    return false;
  }
}

export function dismissInstallHint(now = Date.now()) {
  try {
    window.localStorage.setItem(STORAGE_KEY, String(now));
  } catch {
    /* Private mode: the hint simply returns next visit. */
  }
}

/** Admin app only: public registration and participant links never carry the hint. */
export function isAdminAppPath(pathname: string) {
  return pathname === '/app' || pathname.startsWith('/app/');
}

export function installHintMode(input: {
  phone: boolean;
  standalone: boolean;
  dismissed: boolean;
  pathname: string;
  promptAvailable: boolean;
  iosSafari: boolean;
}): InstallPlatform {
  if (!input.phone || input.standalone || input.dismissed) return null;
  if (!isAdminAppPath(input.pathname)) return null;
  if (input.promptAvailable) return 'prompt';
  return input.iosSafari ? 'ios' : null;
}

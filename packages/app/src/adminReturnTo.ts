const unsafe = (value: string) =>
  value.includes(String.fromCharCode(92)) ||
  [...value].some(
    (char) => char.charCodeAt(0) <= 32 || char.charCodeAt(0) === 127,
  );
const key = 'nennbox.admin.returnTo';
/** Only canonical same-origin app paths; reject URL parser normalization tricks. */
export function validateAdminReturnTo(
  value: unknown,
  origin: string,
): string | null {
  if (typeof value !== 'string' || unsafe(value)) return null;
  try {
    const url = new URL(value, origin);
    if (url.origin !== origin || url.username || url.password) return null;
    const decoded = decodeURIComponent(url.pathname);
    if (
      !url.pathname.startsWith('/app/') ||
      !decoded.startsWith('/app/') ||
      unsafe(decoded) ||
      decoded.includes('//') ||
      decoded.split('/').some((part) => part === '.' || part === '..')
    )
      return null;
    return url.pathname + url.search;
  } catch {
    return null;
  }
}
export function rememberAdminReturnTo() {
  const path = validateAdminReturnTo(
    window.location.href,
    window.location.origin,
  );
  try {
    sessionStorage.removeItem(key);
    if (path) sessionStorage.setItem(key, path);
  } catch {
    /* Sign-in still works without storage. */
  }
}
export function restoreAdminReturnTo() {
  try {
    const stored = sessionStorage.getItem(key);
    sessionStorage.removeItem(key);
    const path = validateAdminReturnTo(stored, window.location.origin);
    if (path && window.location.pathname === '/app')
      window.history.replaceState(window.history.state, '', path);
  } catch {
    /* Storage may be disabled. */
  }
}

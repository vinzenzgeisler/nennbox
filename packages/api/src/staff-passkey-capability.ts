import { isIP } from 'node:net';
import { getDomain } from 'tldts';

/** RP IDs must be domain names; only localhost may use plain HTTP. */
export function staffPasskeyHostSupported(origin: string): boolean {
  try {
    const url = new URL(origin);
    const host = url.hostname;
    if (isIP(host) || host.startsWith('[')) return false;
    if (host === 'localhost') return ['http:', 'https:'].includes(url.protocol);
    return (
      url.protocol === 'https:' &&
      host.length <= 253 &&
      getDomain(host, { allowPrivateDomains: true }) !== null &&
      host.includes('.') &&
      host
        .split('.')
        .every((label) => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i.test(label))
    );
  } catch {
    return false;
  }
}

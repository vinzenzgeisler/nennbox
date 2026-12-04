import { resolveCanonicalOrigin } from '@nennbox/core';
import type { CanonicalOrigin, TenantRef } from '@nennbox/core';
import { compileTrustedProxyList } from './rate-limit.js';

/** What the guard needs from a Hono context; kept structural so tests need no server. */
export interface OriginRequestContext {
  req: { raw: Request };
  env?: unknown;
}

export interface OriginGuard {
  /** The origin the browser used, as far as the API may know it (never trusts untrusted peers). */
  requestOrigin(c: OriginRequestContext): string | null;
  /** The origin a same-origin browser request must carry: canonical when configured, else the request's. */
  expectedOrigin(c: OriginRequestContext): Promise<string | null>;
  /**
   * CSRF guard for cookie-bound public POST routes. An absent `Origin` header is
   * accepted (non-browser clients, and the session cookies are `SameSite=Strict`
   * and `HttpOnly`); `null`, malformed or foreign origins are rejected.
   */
  sameOrigin(c: OriginRequestContext): Promise<boolean>;
  /** Whether cookies for this request must carry `Secure` (the public origin is https). */
  isSecure(c: OriginRequestContext): Promise<boolean>;
}

const lastValue = (value: string | null): string | undefined =>
  value
    ?.split(',')
    .map((part) => part.trim())
    .filter(Boolean)
    .pop();

const peerAddress = (c: OriginRequestContext): string | undefined =>
  (
    (c.env ?? {}) as {
      incoming?: { socket?: { remoteAddress?: string } };
    }
  ).incoming?.socket?.remoteAddress;

/**
 * Origin of the request as seen by the browser. `X-Forwarded-Proto` and
 * `X-Forwarded-Host` are read only when the actual TCP peer is a configured
 * trusted proxy; otherwise the request URL (as the API itself received it) is
 * the only truth. The closest proxy appends last, so the last value counts.
 * A malformed forwarded value from a trusted proxy fails closed (`null`).
 */
export function deriveRequestOrigin(
  c: OriginRequestContext,
  trusted: ReturnType<typeof compileTrustedProxyList>,
): string | null {
  let own: URL;
  try {
    own = new URL(c.req.raw.url);
  } catch {
    return null;
  }
  const remote = peerAddress(c);
  let peerTrusted = false;
  try {
    peerTrusted = Boolean(remote) && trusted(remote!, 0);
  } catch {
    peerTrusted = false;
  }
  if (!peerTrusted) return own.origin;
  const proto = lastValue(c.req.raw.headers.get('x-forwarded-proto'));
  const host = lastValue(c.req.raw.headers.get('x-forwarded-host'));
  const protocol = proto === undefined ? own.protocol : `${proto}:`;
  if (!['http:', 'https:'].includes(protocol.toLowerCase())) return null;
  if (host !== undefined && /[\s/\\@?#]/.test(host)) return null;
  try {
    return new URL(`${protocol.toLowerCase()}//${host ?? own.host}`).origin;
  } catch {
    return null;
  }
}

/**
 * One origin guard for all public cookie routes. With a canonical origin
 * (always configured in production and the Docker distribution) the expected
 * origin is that tenant's configured origin; without it the origin is derived
 * from the request, honouring forwarded headers only from trusted proxies.
 */
export function createOriginGuard(options: {
  trustedProxies?: readonly string[];
  canonicalOrigin?: CanonicalOrigin | undefined;
  resolveTenant?: (request: Request) => Promise<TenantRef | null>;
}): OriginGuard {
  const trusted = compileTrustedProxyList(options.trustedProxies ?? []);
  const requestOrigin = (c: OriginRequestContext) =>
    deriveRequestOrigin(c, trusted);
  const expectedOrigin = async (c: OriginRequestContext) => {
    const { canonicalOrigin, resolveTenant } = options;
    if (canonicalOrigin && resolveTenant) {
      const tenant = await resolveTenant(c.req.raw).catch(() => null);
      if (tenant) return resolveCanonicalOrigin(canonicalOrigin, tenant);
    }
    return requestOrigin(c);
  };
  return {
    requestOrigin,
    expectedOrigin,
    sameOrigin: async (c) => {
      const origin = c.req.raw.headers.get('origin');
      if (origin === null) return true;
      const expected = await expectedOrigin(c);
      return expected !== null && origin === expected;
    },
    isSecure: async (c) =>
      (await expectedOrigin(c))?.startsWith('https://') ?? false,
  };
}

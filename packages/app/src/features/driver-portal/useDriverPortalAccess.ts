import { useCallback, useEffect, useRef, useState } from 'react';
import type { View } from './driverPortalTypes.js';

export const portalUrl = '/public/driver-portal';
export class HttpError extends Error {
  constructor(
    readonly status: number,
    readonly body: unknown = null,
  ) {
    super('Anfrage fehlgeschlagen');
  }
}
export async function json(url: string, method = 'GET', body?: unknown) {
  const response = await fetch(url, {
    method,
    credentials: 'same-origin',
    cache: 'no-store',
    ...(body === undefined
      ? {}
      : {
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(body),
        }),
  });
  if (!response.ok)
    throw new HttpError(
      response.status,
      await response.json().catch(() => null),
    );
  return response.json();
}

const isMissingSession = (status: number) => status === 401 || status === 404;

export function useDriverPortalAccess() {
  const [phase, setPhase] = useState<
    'loading' | 'request' | 'sent' | 'ready' | 'invalid' | 'error'
  >('loading');
  const [erasureEntryId, setErasureEntryId] = useState<string | null>(null);
  const [view, setView] = useState<View | null>(null);
  const [paymentReturn] = useState(() =>
    ['return', 'success'].includes(
      new URLSearchParams(location.search).get('payment') ?? '',
    ),
  );
  const paymentChecks = useRef(0);
  const redeemed = useRef<string | null>(null);
  const inFlight = useRef(false);
  const refresh = useCallback(async () => {
    try {
      const data = (await json(portalUrl).catch(async (error: unknown) => {
        if (error instanceof HttpError && error.status === 404) {
          try {
            return await json(`${portalUrl}/health-erasure`);
          } catch {
            /* Preserve the original session failure. */
          }
        }
        throw error;
      })) as View;
      if ('healthErasureOnly' in data && data.healthErasureOnly === true) {
        const reduced = data as unknown as { entries: { id: string }[] };
        setView(null);
        setErasureEntryId(reduced.entries[0]?.id ?? null);
        setPhase('invalid');
      } else {
        setErasureEntryId(null);
        setView(data);
        setPhase('ready');
      }
    } catch (error) {
      setPhase('error');
      throw error;
    }
  }, []);
  // A signed webhook can arrive after Stripe returns the browser. Refresh the
  // authenticated view for a bounded time instead of leaving a stale balance.
  useEffect(() => {
    if (
      !paymentReturn ||
      phase !== 'ready' ||
      !view?.payment?.checkoutPending ||
      view.payment.status === 'paid' ||
      paymentChecks.current >= 8
    )
      return;
    const timer = setTimeout(() => {
      paymentChecks.current += 1;
      void refresh().catch(() => undefined);
    }, 2500);
    return () => clearTimeout(timer);
  }, [paymentReturn, phase, view, refresh]);
  const retry = useCallback(async () => {
    if (inFlight.current) return;
    inFlight.current = true;
    setPhase('loading');
    const token = new URLSearchParams(location.hash.slice(1)).get('token');
    try {
      if (token && redeemed.current !== token) {
        try {
          await json(`${portalUrl}/redeem`, 'POST', { token });
          redeemed.current = token;
        } catch (error) {
          setPhase(
            error instanceof HttpError &&
              error.status >= 400 &&
              error.status < 500
              ? 'invalid'
              : 'error',
          );
          return;
        }
        history.replaceState(
          history.state,
          '',
          location.pathname + location.search,
        );
      }
      try {
        await refresh();
      } catch (error) {
        // Only a missing session on the initial visit needs a new link. The
        // API answers a missing or expired session with 404 ("Link
        // unavailable"); 401 is accepted for proxies that map it that way.
        setPhase(
          !redeemed.current &&
            !token &&
            error instanceof HttpError &&
            isMissingSession(error.status)
            ? 'request'
            : 'error',
        );
      }
    } finally {
      inFlight.current = false;
    }
  }, [refresh]);
  useEffect(() => {
    void retry();
    // Plain in-page anchors (#section) only scroll; the portal reloads solely
    // when the hash carries a new access link.
    const openLink = () => {
      const token = new URLSearchParams(location.hash.slice(1)).get('token');
      if (token && token !== redeemed.current) void retry();
    };
    window.addEventListener('hashchange', openLink);
    return () => window.removeEventListener('hashchange', openLink);
  }, [retry]);
  return {
    phase,
    setPhase,
    view,
    setView,
    refresh,
    retry,
    erasureEntryId,
    setErasureEntryId,
  };
}

/** Registers the app-shell service worker and reports waiting updates (#381). */

export interface ServiceWorkerEnvironment {
  production: boolean;
  secureContext: boolean;
  supported: boolean;
}

/** Production builds on HTTPS or localhost only; the Vite dev server never gets a worker. */
export function canRegisterServiceWorker(env: ServiceWorkerEnvironment) {
  return env.production && env.secureContext && env.supported;
}

type Listener = (available: boolean) => void;
const listeners = new Set<Listener>();
let waiting: ServiceWorker | null = null;
let reloading = false;

/**
 * The first install claims the open page (`clients.claim()`); reloading then would drop what the
 * page already consumed, e.g. the `/setup#token=` fragment (#464). Only a takeover from an
 * existing controller (an update the person confirmed) reloads onto the new bundles.
 */
export function createTakeoverGate(controlled: boolean) {
  let hasController = controlled;
  return () => {
    const reload = hasController;
    hasController = true;
    return reload;
  };
}

function setWaiting(worker: ServiceWorker | null) {
  waiting = worker;
  for (const listener of listeners) listener(worker !== null);
}

export function subscribeToUpdate(listener: Listener) {
  listeners.add(listener);
  listener(waiting !== null);
  return () => {
    listeners.delete(listener);
  };
}

/** The new worker takes over, then the page reloads once onto the new bundles. */
export function applyUpdate() {
  waiting?.postMessage({ type: 'SKIP_WAITING' });
}

function watch(registration: ServiceWorkerRegistration) {
  const adopt = (worker: ServiceWorker | null) => {
    // A first install has no controller yet and needs no prompt.
    if (worker && navigator.serviceWorker.controller) setWaiting(worker);
  };
  adopt(registration.waiting);
  registration.addEventListener('updatefound', () => {
    const worker = registration.installing;
    worker?.addEventListener('statechange', () => {
      if (worker.state === 'installed') adopt(worker);
    });
  });
}

export function registerServiceWorker(
  env: ServiceWorkerEnvironment = {
    production: import.meta.env.PROD,
    secureContext: window.isSecureContext,
    supported: 'serviceWorker' in navigator,
  },
) {
  if (!canRegisterServiceWorker(env)) return;
  const shouldReload = createTakeoverGate(
    navigator.serviceWorker.controller !== null,
  );
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!shouldReload() || reloading) return;
    reloading = true;
    window.location.reload();
  });
  window.addEventListener('load', () => {
    void navigator.serviceWorker
      .register('/sw.js', { scope: '/', updateViaCache: 'none' })
      .then((registration) => {
        watch(registration);
        const check = () => void registration.update().catch(() => undefined);
        document.addEventListener('visibilitychange', () => {
          if (document.visibilityState === 'visible') check();
        });
        window.setInterval(check, 60 * 60 * 1000);
      })
      .catch(() => undefined);
  });
}

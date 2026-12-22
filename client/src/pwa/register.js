/**
 * Service-worker registration and the "New version available — Reload" flow (W2-B #10).
 * Production builds only (the dev server never registers a worker). A new worker waits until the
 * student clicks Reload, so a running mock exam or review is never reloaded under their feet.
 */
const listeners = new Set();
let waitingWorker = null;
let reloadRequested = false;

const emit = () => listeners.forEach((listener) => listener(Boolean(waitingWorker)));

export function onUpdateAvailable(listener) {
  listeners.add(listener);
  listener(Boolean(waitingWorker));
  return () => listeners.delete(listener);
}

/** Activates the waiting worker; the page reloads when it takes control. */
export function applyUpdate() {
  if (!waitingWorker) return;
  reloadRequested = true;
  waitingWorker.postMessage({ type: 'SKIP_WAITING' });
}

export function registerServiceWorker() {
  if (!import.meta.env.PROD || typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;

  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!reloadRequested) return; // first install (clients.claim) must not reload the page
    reloadRequested = false;
    window.location.reload();
  });

  const register = async () => {
    try {
      const registration = await navigator.serviceWorker.register('/sw.js', { scope: '/' });
      const watch = (worker) => {
        if (!worker) return;
        worker.addEventListener('statechange', () => {
          if (worker.state === 'installed' && navigator.serviceWorker.controller) {
            waitingWorker = worker;
            emit();
          }
        });
      };
      if (registration.waiting && navigator.serviceWorker.controller) {
        waitingWorker = registration.waiting;
        emit();
      }
      registration.addEventListener('updatefound', () => watch(registration.installing));
      const check = () => registration.update().catch(() => {});
      window.setInterval(check, 60 * 60 * 1000);
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') check();
      });
    } catch {
      // No service worker (unsupported, blocked, http): the app works online as before.
    }
  };

  if (document.readyState === 'complete') register();
  else window.addEventListener('load', register, { once: true });
}

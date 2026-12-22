/**
 * Online/offline state for the UI (W2-B #10): the browser's navigator.onLine plus what the service
 * worker reports (it notices when the server does not answer even though the device is "online").
 */
let swOffline = false;
const listeners = new Set();
const emit = () => listeners.forEach((listener) => listener(isOffline()));

export const isOffline = () => (typeof navigator !== 'undefined' && navigator.onLine === false) || swOffline;

/** Mark the network as reachable/unreachable from page code (e.g. after a request without response). */
export function reportNetwork(ok) {
  if (swOffline === !ok) return;
  swOffline = !ok;
  emit();
}

export function initNetworkStatus() {
  if (typeof window === 'undefined') return;
  navigator.serviceWorker?.addEventListener('message', (event) => {
    if (event.data?.type === 'NETWORK_STATUS') reportNetwork(Boolean(event.data.online));
  });
  window.addEventListener('online', () => {
    swOffline = false;
    emit();
  });
  window.addEventListener('offline', emit);
}

export function onNetworkChange(listener) {
  listeners.add(listener);
  listener(isOffline());
  return () => listeners.delete(listener);
}

/** "Install app" support (W2-B #10): keeps the browser's beforeinstallprompt event for a button. */
let deferredPrompt = null;
const listeners = new Set();
const emit = () => listeners.forEach((listener) => listener(Boolean(deferredPrompt)));

export function initInstallPrompt() {
  if (typeof window === 'undefined') return;
  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault();
    deferredPrompt = event;
    emit();
  });
  window.addEventListener('appinstalled', () => {
    deferredPrompt = null;
    emit();
  });
}

export function onInstallAvailable(listener) {
  listeners.add(listener);
  listener(Boolean(deferredPrompt));
  return () => listeners.delete(listener);
}

export const isStandalone = () =>
  typeof window !== 'undefined' && (window.matchMedia?.('(display-mode: standalone)').matches || window.navigator.standalone === true);

/** Shows the browser's install dialog. Resolves to 'accepted' | 'dismissed' | 'unavailable'. */
export async function promptInstall() {
  if (!deferredPrompt) return 'unavailable';
  const prompt = deferredPrompt;
  deferredPrompt = null;
  emit();
  prompt.prompt();
  const { outcome } = await prompt.userChoice;
  return outcome;
}

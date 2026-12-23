/**
 * Notifications that also arrive while PrepMate is closed (web push). Switched on per browser in Account; the
 * PrepMate server sends them through the push service of the browser. Needs https (or this computer itself).
 */
import { deletePushSubscription, getPushKey, savePushSubscription } from '@/services/push.service';
import { readJSON, removeKey, writeJSON } from '@/utils/storage';
import { sameKey, toKeyBytes } from './pushKey';

const SCOPE = '/push/';
const OWNER_KEY = 'prepmate:push-owner'; // whose reminders this browser gets
const READY_MS = 10_000;

/** 'ok' | 'insecure' (http in the network) | 'install' (iPhone: only as an app on the home screen) | 'unsupported' */
export function pushSupport() {
  if (!window.isSecureContext) return 'insecure';
  if ('serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window) return 'ok';
  return /iPhone|iPad/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1) ? 'install' : 'unsupported';
}

const findRegistration = async () => {
  const registration = await navigator.serviceWorker.getRegistration(SCOPE);
  return registration?.scope.endsWith(SCOPE) ? registration : null; // not the offline worker of the whole site
};

/** The subscription of this browser, or null. */
export async function currentPush() {
  if (pushSupport() !== 'ok') return null;
  try {
    return (await (await findRegistration())?.pushManager.getSubscription()) ?? null;
  } catch {
    return null;
  }
}

const whenActive = (registration) =>
  new Promise((resolve, reject) => {
    const worker = registration.installing ?? registration.waiting;
    if (registration.active || !worker) {
      resolve();
      return;
    }
    const timer = window.setTimeout(() => reject(new Error('The notification worker did not start')), READY_MS);
    worker.addEventListener('statechange', () => {
      if (worker.state === 'redundant') {
        window.clearTimeout(timer);
        reject(new Error('The notification worker failed to activate'));
        return;
      }
      if (worker.state !== 'activated') return;
      window.clearTimeout(timer);
      resolve();
    });
  });

/** Call it after the permission was given. */
export async function enablePush(userId) {
  const [registration, publicKey] = await Promise.all([navigator.serviceWorker.register('/push-sw.js', { scope: SCOPE }), getPushKey()]);
  await whenActive(registration);
  const applicationServerKey = toKeyBytes(publicKey);
  let subscription = await registration.pushManager.getSubscription();
  if (subscription && !sameKey(subscription.options.applicationServerKey, applicationServerKey)) {
    await subscription.unsubscribe(); // made with the keys of another installation
    subscription = null;
  }
  subscription ??= await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey });
  try {
    await savePushSubscription(subscription);
  } catch (error) {
    await subscription.unsubscribe().catch(() => {});
    throw error;
  }
  writeJSON(OWNER_KEY, userId);
}

/** Never rejects: once the browser has given up its address, the server cannot reach it and forgets it. */
export async function disablePush({ tellServer = true } = {}) {
  const subscription = await currentPush();
  removeKey(OWNER_KEY);
  if (!subscription) return;
  if (tellServer) await deletePushSubscription(subscription.endpoint).catch(() => {});
  await subscription.unsubscribe().catch(() => {});
}

/** On each start: tells the server the present time zone. Another student at this browser has not asked for reminders. */
export async function syncPush(userId) {
  const subscription = await currentPush();
  if (!subscription) return;
  if (readJSON(OWNER_KEY, null) !== userId) await subscription.unsubscribe().catch(() => {});
  else if (Notification.permission === 'granted') await savePushSubscription(subscription).catch(() => {});
}

/**
 * Local notifications (W2-B). Uses the service worker registration when there is one (works for the
 * installed app and when the tab is in the background), otherwise the page Notification API.
 * No push service is involved: notifications are only shown while PrepMate is running.
 */
export const notificationsSupported = () => typeof window !== 'undefined' && 'Notification' in window;

export const notificationPermission = () => (notificationsSupported() ? Notification.permission : 'unsupported');

/** Must be called from a user gesture (click). Resolves to 'granted' | 'denied' | 'default' | 'unsupported'. */
export async function requestNotificationPermission() {
  if (!notificationsSupported()) return 'unsupported';
  if (Notification.permission !== 'default') return Notification.permission;
  try {
    return await Notification.requestPermission();
  } catch {
    return Notification.permission;
  }
}

export async function showLocalNotification(title, { body, tag, url = '/dashboard' } = {}) {
  if (notificationPermission() !== 'granted') return false;
  const options = { body, tag, icon: '/icons/icon-192.png', badge: '/icons/badge-72.png', data: { url }, renotify: Boolean(tag) };
  try {
    const registration = 'serviceWorker' in navigator ? await navigator.serviceWorker.getRegistration() : null;
    if (registration?.showNotification) {
      await registration.showNotification(title, options);
      return true;
    }
    const notification = new Notification(title, options);
    notification.onclick = () => {
      window.focus();
      notification.close();
    };
    return true;
  } catch {
    return false;
  }
}

let audioContext = null;

/** Create/resume the audio context inside a click so a later chime is allowed by autoplay rules. */
export function primeAudio() {
  try {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    audioContext ??= new Ctx();
    if (audioContext.state === 'suspended') audioContext.resume();
  } catch {
    audioContext = null;
  }
}

/** Soft two-note chime made with WebAudio (no sound file needed). */
export function playChime() {
  try {
    primeAudio();
    if (!audioContext) return;
    const start = audioContext.currentTime + 0.02;
    [880, 1318.5].forEach((frequency, i) => {
      const osc = audioContext.createOscillator();
      const gain = audioContext.createGain();
      osc.type = 'sine';
      osc.frequency.value = frequency;
      const t = start + i * 0.22;
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.exponentialRampToValueAtTime(0.25, t + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.5);
      osc.connect(gain).connect(audioContext.destination);
      osc.start(t);
      osc.stop(t + 0.55);
    });
  } catch {
    // Audio unavailable: the visual change and notification still happen.
  }
}

import { clearTryDraft } from '../sections/TryQuestion/tryDraft.js';
import { readJSON, removeKey, storedKeys, writeJSON } from '../utils/storage.js';

/**
 * Per-user offline data (W2-B, #10). The service worker keeps read-only API responses in a cache
 * named `prepmate-data-<userId>` (see pwa/sw.js); the page clears it on logout / account deletion
 * and removes other users' caches when someone signs in.
 */
export const DATA_CACHE_PREFIX = 'prepmate-data-';
const PROFILE_KEY = 'prepmate:offlineProfile';

/** Questions and answers of one subject, kept on this device. */
export const chatKey = (userId, subjectId) => `prepmate:chat:${userId}:${subjectId}`;

/** An answer that is not saved yet, kept on this device. */
export const recallDraftKey = (userId, questionId) => `prepmate:recall:${userId}:${questionId}`;

const hasCaches = () => typeof window !== 'undefined' && 'caches' in window;

/** Deletes cached API data of every user except `keepUserId` (all when omitted). */
export async function clearOfflineData(keepUserId = null) {
  if (!hasCaches()) return;
  try {
    const keys = await window.caches.keys();
    await Promise.all(
      keys
        .filter((key) => key.startsWith(DATA_CACHE_PREFIX) && key !== `${DATA_CACHE_PREFIX}${keepUserId}`)
        .map((key) => window.caches.delete(key)),
    );
  } catch {
    // Cache storage unavailable (private mode): nothing to clear.
  }
}

/** Minimal profile (no email) so a signed-in student can open the app offline. */
export function rememberOfflineProfile(user) {
  if (!user?.id) return;
  writeJSON(PROFILE_KEY, { id: user.id, name: user.name, preferredLanguage: user.preferredLanguage });
}

export function readOfflineProfile() {
  const profile = readJSON(PROFILE_KEY, null);
  return profile && typeof profile.id === 'string' && /^[a-f\d]{24}$/i.test(profile.id) ? profile : null;
}

/** Everything a signed-out browser should not keep: cached API data, offline profile, per-user state. */
export async function forgetUserData(userId) {
  removeKey(PROFILE_KEY);
  clearTryDraft(); // a course that was begun on the home page
  // Which courses this student had here: the layout of cheat sheets, ticks of old plans.
  for (const prefix of ['prepmate:cheatsheet:', 'prepmate:plan:']) for (const key of storedKeys(prefix)) removeKey(key);
  if (userId) {
    for (const key of [`prepmate:setup:${userId}`, `prepmate:prefs:${userId}`, `prepmate:pomodoro:${userId}`, `prepmate:pendingSessions:${userId}`, `prepmate:reminder:${userId}`]) {
      removeKey(key);
    }
    for (const key of storedKeys(chatKey(userId, ''))) removeKey(key);
    for (const key of storedKeys(recallDraftKey(userId, ''))) removeKey(key);
  }
  await clearOfflineData(null);
}

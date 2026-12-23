import axios from 'axios';
import { getLanguage } from '@/i18n/core.js';
import { readJSON, removeKey, writeJSON } from '@/utils/storage';

export const API_BASE_URL = import.meta.env.VITE_API_URL || '/api/v1';

// The access token lives only in memory; the refresh token is an httpOnly cookie.
let accessToken = null;

// The refresh cookie is httpOnly, so JS cannot see it. This flag remembers that a session exists so
// anonymous visitors skip the refresh probe on load (no guaranteed 401 in the console on every visit).
const SESSION_HINT_KEY = 'prepmate:hasSession';

export function hasSessionHint() {
  return readJSON(SESSION_HINT_KEY, false) === true;
}

export function setSessionHint(active) {
  if (active) writeJSON(SESSION_HINT_KEY, true);
  else removeKey(SESSION_HINT_KEY);
}
let refreshPromise = null;
let sessionEpoch = 0;

/** Invalidates any in-flight refresh or retry from an earlier login/logout cycle. */
export function bumpSessionEpoch() {
  sessionEpoch += 1;
  refreshPromise = null;
}

// W2-B (PWA): id of the signed-in user, sent as X-PrepMate-Scope on GETs (per-user offline cache).
let cacheScope = null;
const SAME_ORIGIN_API = API_BASE_URL.startsWith('/');
export function setCacheScope(userId) {
  cacheScope = userId || null;
}
const sessionListeners = { onRefresh: null, onExpired: null };

export function getAccessToken() {
  return accessToken;
}

export function setAccessToken(token) {
  accessToken = token || null;
}

/** AuthProvider registers callbacks so the UI follows silent refreshes and expired sessions. */
export function setSessionListeners({ onRefresh, onExpired }) {
  sessionListeners.onRefresh = onRefresh ?? null;
  sessionListeners.onExpired = onExpired ?? null;
}

/** The server says its own sentences (explanations, feedback) in this language. */
const inInterfaceLanguage = (config) => {
  config.headers['Accept-Language'] = getLanguage();
  return config;
};

const api = axios.create({
  baseURL: API_BASE_URL,
  withCredentials: true,
  headers: { Accept: 'application/json' },
  timeout: 60_000,
});

// Bare client for the refresh call so it never goes through the 401 interceptor.
const refreshClient = axios.create({ baseURL: API_BASE_URL, withCredentials: true, timeout: 20_000 });

/**
 * Exchange the refresh cookie for a new access token. Concurrent callers share one
 * in-flight request, which matters because the server rotates the cookie on every refresh.
 */
export function refreshSession() {
  const epoch = sessionEpoch;
  if (!refreshPromise) {
    refreshPromise = refreshClient
      .post('/auth/refresh')
      .then(({ data }) => {
        if (epoch !== sessionEpoch) throw Object.assign(new Error('Session changed'), { code: 'SESSION_CHANGED' });
        setAccessToken(data.accessToken);
        setSessionHint(true);
        sessionListeners.onRefresh?.(data.user);
        return data;
      })
      .catch((error) => {
        if (epoch === sessionEpoch && error.response?.status === 401) setSessionHint(false);
        throw error;
      })
      .finally(() => {
        refreshPromise = null;
      });
  }
  return refreshPromise;
}

const AUTH_PATHS_WITHOUT_RETRY = ['/auth/login', '/auth/register', '/auth/refresh', '/auth/logout'];

api.interceptors.request.use(inInterfaceLanguage);
api.interceptors.request.use((config) => {
  if (accessToken) {
    config.headers.Authorization = `Bearer ${accessToken}`;
  }
  // W2-B (PWA): tells the service worker whose offline cache a read-only GET belongs to. Same-origin
  // API only (a custom header would trigger CORS preflights on a separate API origin).
  if (cacheScope && SAME_ORIGIN_API && (config.method ?? 'get').toLowerCase() === 'get') {
    config.headers['X-PrepMate-Scope'] = cacheScope;
  }
  return config;
});

api.interceptors.response.use(
  (response) => response,
  async (error) => {
    const original = error.config;
    const status = error.response?.status;
    const skip = !original || original._retried || AUTH_PATHS_WITHOUT_RETRY.some((path) => original.url?.startsWith(path));

    if (status !== 401 || skip) {
      return Promise.reject(error);
    }

    original._retried = true;
    const epoch = sessionEpoch;
    try {
      await refreshSession();
      if (epoch !== sessionEpoch) return Promise.reject(error);
    } catch (refreshError) {
      if (epoch !== sessionEpoch) return Promise.reject(error);
      // Only a 401 from /auth/refresh means the session is really gone. Network errors, 429 and
      // 5xx are transient: fail this request but keep the user logged in so a later call can
      // refresh again.
      if (refreshError?.response?.status === 401) {
        setAccessToken(null);
        sessionListeners.onExpired?.();
        return Promise.reject(error);
      }
      return Promise.reject(refreshError);
    }
    original.headers = { ...original.headers, Authorization: `Bearer ${accessToken}` };
    return api(original);
  },
);

export default api;

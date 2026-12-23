import api, { hasSessionHint, refreshSession, setAccessToken, setSessionHint } from './api';

export async function register({ name, email, password, preferredLanguage, uiLanguage, acceptTerms, confirmAge }) {
  const body = { name, email, password, acceptTerms, confirmAge }; // the API requires both confirmations
  if (preferredLanguage) body.preferredLanguage = preferredLanguage;
  if (uiLanguage) body.uiLanguage = uiLanguage; // R3-D: also the language of the confirmation email
  const { data } = await api.post('/auth/register', body);
  setAccessToken(data.accessToken);
  setSessionHint(true);
  return data.user;
}

export async function login({ email, password }) {
  const { data } = await api.post('/auth/login', { email, password });
  setAccessToken(data.accessToken);
  setSessionHint(true);
  return data.user;
}

let restorePromise = null;

/**
 * Restore the session from the refresh cookie on app load. Memoised for the page lifetime so
 * React StrictMode's double effect never sends two refreshes with the same (rotating) cookie.
 */
export function restoreSession() {
  if (!restorePromise) {
    restorePromise = hasSessionHint()
      ? refreshSession().then((data) => data.user)
      : Promise.reject(new Error('No saved session'));
  }
  return restorePromise;
}

export async function logout() {
  try {
    await api.post('/auth/logout');
  } finally {
    setAccessToken(null);
    setSessionHint(false);
  }
}

export async function getMe() {
  const { data } = await api.get('/auth/me');
  return data.user;
}

export async function updateMe(changes) {
  const { data } = await api.patch('/auth/me', changes);
  return data.user;
}

/** Logs every other device out; this one goes on with a new session. */
export async function changePassword({ currentPassword, newPassword }) {
  const { data } = await api.post('/auth/me/password', { currentPassword, newPassword });
  setAccessToken(data.accessToken);
  setSessionHint(true);
  return data.user;
}

export async function deleteAccount(password) {
  await api.delete('/auth/me', { data: { password } });
  setAccessToken(null);
  setSessionHint(false);
}

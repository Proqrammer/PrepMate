import api from './api';

/** Preferences, focus sessions and the Today card (W2-B, features #10–#12). */
export async function getPreferences({ signal } = {}) {
  const { data } = await api.get('/preferences', { signal });
  return data.preferences;
}

export async function updatePreferences(changes) {
  const { data } = await api.patch('/preferences', changes);
  return data.preferences;
}

/** session: { clientId, subjectId?, startedAt (ISO), durationMin } — idempotent by clientId. */
export async function recordStudySession(session) {
  const { data } = await api.post('/study-sessions', session);
  return data.session;
}

export async function listStudySessions({ days = 7, subjectId, signal } = {}) {
  const { data } = await api.get('/study-sessions', { params: { days, subjectId }, signal });
  return data;
}

export const userTimeZone = () => {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch {
    return 'UTC';
  }
};

export async function getToday({ signal } = {}) {
  const { data } = await api.get('/today', { params: { tz: userTimeZone() }, signal });
  return data.today;
}

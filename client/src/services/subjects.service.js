import api from './api';

/** The menu of the app shows the subjects too: it reloads them on this event. */
export const SUBJECTS_CHANGED = 'prepmate:subjects-changed';
const changed = () => window.dispatchEvent(new Event(SUBJECTS_CHANGED));

export async function listSubjects({ signal } = {}) {
  const { data } = await api.get('/subjects', { signal });
  return data.subjects;
}

/** Resolves to `{ subject, materials, stats, latestJob }`. */
export async function getSubject(subjectId, { signal } = {}) {
  const { data } = await api.get(`/subjects/${subjectId}`, { signal });
  return data;
}

export async function createSubject(payload) {
  const { data } = await api.post('/subjects', payload);
  changed();
  return data.subject;
}

export async function updateSubject(subjectId, changes) {
  const { data } = await api.patch(`/subjects/${subjectId}`, changes);
  changed();
  return data.subject;
}

export async function deleteSubject(subjectId) {
  await api.delete(`/subjects/${subjectId}`);
  changed();
}

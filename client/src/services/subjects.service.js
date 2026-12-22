import api from './api';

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
  return data.subject;
}

export async function updateSubject(subjectId, changes) {
  const { data } = await api.patch(`/subjects/${subjectId}`, changes);
  return data.subject;
}

export async function deleteSubject(subjectId) {
  await api.delete(`/subjects/${subjectId}`);
}

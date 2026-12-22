import api from './api';

/** Link to the question list of a course: `{ token, count }`, token null when it is not shared. */
export async function getShare(subjectId, { signal } = {}) {
  const { data } = await api.get(`/subjects/${subjectId}/share`, { signal });
  return data;
}

/** Makes the link, or returns the one there is. */
export async function createShare(subjectId) {
  const { data } = await api.post(`/subjects/${subjectId}/share`);
  return data;
}

export async function stopShare(subjectId) {
  await api.delete(`/subjects/${subjectId}/share`);
}

export const shareUrl = (token) => `${window.location.origin}/lists/${token}`;

/** Public: `{ name, count, questions: [{ text, parts, group, slides }] }`. */
export async function getSharedList(token, { signal } = {}) {
  const { data } = await api.get(`/shared-lists/${encodeURIComponent(token)}`, { signal });
  return data;
}

/** Copies a shared list into a course (a new one without `subjectId`): `{ subjectId, added }`. */
export async function importSharedList(token, subjectId) {
  const { data } = await api.post(`/shared-lists/${encodeURIComponent(token)}/import`, subjectId ? { subjectId } : {});
  return data;
}

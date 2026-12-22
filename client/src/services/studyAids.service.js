import api from './api';

/** Cheat sheet (R3-3) and concept map (R3-4): read-only, computed locally on the server. */

export async function getCheatSheet(subjectId, { signal } = {}) {
  const { data } = await api.get(`/subjects/${subjectId}/cheatsheet`, { signal, timeout: 60_000 });
  return data.cheatSheet;
}

export async function getConceptMap(subjectId, { signal } = {}) {
  const { data } = await api.get(`/subjects/${subjectId}/concept-map`, { signal, timeout: 60_000 });
  return data.conceptMap;
}
